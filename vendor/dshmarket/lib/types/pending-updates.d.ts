/**
 * The journal for the desktop manager's only update shape: remove, then add.
 *
 * dsh 0.2.1's plugin manager has no in-place update (#896): `add` on a package
 * the profile already declares is refused before pnpm runs. Every update on
 * that host is therefore two operations — `removeBundle` and `installBundle` —
 * and the first one writes the profile. When the host's own reload never
 * returns (its reconciliation awaits plugin lifecycles with no deadline), the
 * removal is already on disk and the replacement never runs: after the next
 * restart the plugin is simply gone (#928).
 *
 * This journal is written BEFORE the removal and cleared only once the install
 * settles. The next start reads it and puts back whatever is missing, so an
 * interrupted update ends as "installed, one restart later" instead of as a
 * plugin the user has to notice is gone.
 *
 * The file lives beside the market's other per-profile state
 * (`<profile>/.dsh-market/`), not in the market's memory and not in DSH home:
 * a profile copied or reset elsewhere must not inherit another profile's
 * unfinished update, and a test that builds a throwaway profile must not touch
 * the real one.
 */
/** One removal that has not been answered by a settled install. */
export interface PendingUpdate {
    id: string;
    profile: string;
    name: string;
    /** Version present before the removal; empty when the manifest could not tell. */
    from: string;
    /** Exact version being installed; empty when the spec was a range or tag. */
    to: string;
    /** The spec the user's update targeted, used when `to` is not exact. */
    spec: string;
    /**
     * The source the build on disk came from — a Git pin for a Git bundle.
     *
     * A Git bundle's version is only a number in its package.json, so the
     * version alone cannot name the thing to put back: `name@3.1.0` is an npm
     * package that may not exist there at all (the reported case: a plugin
     * published to npm only up to 2.1.0 while its Git commits carry 3.1.x).
     * The source is the install target that actually produced the build, so it
     * is the only target that can restore it.
     */
    source?: string;
    step: 'removing' | 'installing';
    attempts: number;
    /** Older journals have no flag and report the exhausted update once on upgrade. */
    abandonmentReported?: boolean;
    startedAt: string;
}
export interface PendingUpdateInput {
    profile: string;
    name: string;
    from: string;
    to: string;
    spec: string;
    /** The source the package was installed from; a Git pin for a Git bundle. */
    source?: string;
}
/**
 * The per-profile journal file.
 *
 * The market's other durable per-profile state (`state.json`, `log.ndjson`)
 * already lives in this directory, so this needs no new location, no DSH home
 * resolution, and no path handed down from the host.
 */
export declare function pendingUpdatesFile(profileDirectory: string): string;
export declare class PendingUpdateJournal {
    readonly file: string;
    constructor(file: string);
    static forProfile(profileDirectory: string): PendingUpdateJournal;
    list(): PendingUpdate[];
    /**
     * Record an update that is about to unload its plugin. Upserts by
     * profile+name: a retry of the same update replaces the earlier record
     * instead of leaving a second one to repair on the next start.
     */
    begin(input: PendingUpdateInput): PendingUpdate;
    mark(id: string, step: PendingUpdate['step']): void;
    /** The install settled: there is nothing left to repair for this package. */
    finish(id: string): void;
    /**
     * Drop any record for one package. An explicit uninstall supersedes an
     * interrupted update; repairing afterwards would resurrect a plugin the
     * user just removed on purpose.
     */
    forget(profile: string, name: string): void;
    /** Only an explicit dismissal of this exhausted update may retire the record. */
    dismissAbandoned(profile: string, name: string, id: string): boolean;
    /** Keep the task actionable across starts, but emit the terminal error just once. */
    reportAbandoned(id: string, report: RepairReport, lastFailure?: string): void;
    /** Count a start that could not settle it, without forgetting the record. */
    bump(id: string): void;
    private read;
    /** Same-directory replace: a crash mid-write leaves the previous journal, not half a record. */
    private write;
}
/** A desktop-manager call that did not settle within its deadline. */
export declare class DeadlineExceeded extends Error {
    readonly label: string;
    readonly ms: number;
    constructor(label: string, ms: number);
}
/**
 * Bound a manager call that the host should answer but may never do.
 *
 * The host's reconciliation has no deadline of its own, so a plugin whose
 * lifecycle never settles takes the promise with it: the route waits forever
 * and the UI keeps saying "updating". A deadline cannot cancel the host, but
 * it ends the market's wait, and the journal makes the next start finish the
 * job.
 */
export declare function withDeadline<T>(work: Promise<T>, ms: number, label: string): Promise<T>;
/** The subset of the desktop manager repair needs; structural on purpose. */
export interface RepairManager {
    installBundle(spec: string, options?: {
        requestId?: string;
    }): Promise<{
        application: string;
        error?: unknown;
        packageResult?: {
            exitCode: number | null;
        };
    }>;
    /**
     * Optional so a minimal manager still works. Needed when the interrupted
     * update died between its install being refused and its removal landing:
     * the dependency line is still there, so `add` answers `already-installed`.
     */
    removeBundle?(name: string): Promise<{
        application: string;
        error?: unknown;
    }>;
}
export interface RepairOptions {
    profile: string;
    profileDirectory: string;
    manager: RepairManager;
    journal?: PendingUpdateJournal;
    timeoutMs?: number;
}
export type RepairFailureCause = 'version-changed' | 'refused' | 'not-composed' | 'timeout' | 'unknown' | 'abandoned'
/** The reinstall did not run, but the build from before the update is installed and loaded. */
 | 'kept-old';
export interface RepairReport {
    /** Journal identities for this run; a late report may describe a superseded update. */
    recordIds?: ReadonlyMap<string, string>;
    /** Packages a previous start removed and this one put back. */
    reinstalled: string[];
    /** Records that needed no work: the profile already held a settled version. */
    finished: string[];
    failed: Array<{
        name: string;
        reason: string;
        cause: RepairFailureCause;
    }>;
    /** Packages the market has stopped retrying by itself (see MAX_AUTO_REPAIR_ATTEMPTS). */
    abandoned: string[];
}
export declare const REPAIR_INSTALL_TIMEOUT_MS = 300000;
/**
 * How many starts may each spend up to REPAIR_INSTALL_TIMEOUT_MS trying to put
 * one package back before the market stops trying by itself.
 *
 * Retrying is right while the cause might be transient (offline, a registry
 * briefly down, the host still shutting down). It stops being right when every
 * start pays the full timeout for a spec that will never install — the shape a
 * reporter lived through on the Desktop host (#1061: five days of failing
 * reinstalls on every boot, all of it invisible). The record is kept, so the
 * package is not forgotten; only the automatic attempt stops, and the user is
 * told where to act.
 */
export declare const MAX_AUTO_REPAIR_ATTEMPTS = 3;
/**
 * Whether this profile is actually composed with the package.
 *
 * `readInstalledVersion` only looks at node_modules, and the half-removed
 * state #928 describes is exactly "still on disk, no longer declared" —
 * treating that as settled cleared the record while the plugin was not
 * composed at all (#949 review). Being declared is necessary but not
 * sufficient: a package that loads through the bundle layer is composed only
 * when the profile lists it in `dsh.profile.bundles`, and the desktop manager
 * can fail at its application stage AFTER writing the build and the
 * dependency but BEFORE that row (#928) — the reporter's restart restored
 * files and dependencies, left `dsh.profile.bundles` without the name, and
 * the record said "recorded as finished".
 *
 * The row is required only of a package that declares `dsh.bundle`: a
 * client-only package has no bundle layer to be listed in, and demanding the
 * row of one would reinstall it on every start.
 */
export declare function isPackageComposed(profile: string, profileDirectory: string, name: string): boolean;
/**
 * The target that puts one package back where it was.
 *
 * The version alone cannot name it. A package installed from a Git commit
 * carries a version in its package.json, but `name@3.1.0` is an npm package
 * that need not exist there at all — the reported case was a plugin whose npm
 * releases stop at 2.1.0 while its commits carry 3.1.x, so every start-up
 * repair asked npm for a version that was never published and failed with
 * `ERR_PNPM_NO_MATCHING_VERSION`, forever.
 *
 * So the source wins when the record knows one: it is the install target
 * that actually produced the build on disk, and the only one that can
 * restore it. A registry package keeps the `name@version` target, because
 * that is exactly what it was installed from.
 */
export declare function repairTargetOf(entry: PendingUpdate, declaredSource?: string): string;
/**
 * Drop a profile write lock whose owner is gone.
 *
 * A host killed mid-update leaves `<profile>/package.json.lock` naming a PID
 * that no longer exists; the repair's reinstall then waits out the full lock
 * timeout and fails, every start (#914's premise, applied to this path). A
 * live PID — including this very process — is never touched.
 */
export declare function clearStaleProfileLock(profileDirectory: string): boolean;
/**
 * Finish or forget every update an earlier run left half-applied.
 *
 * Called once the composition has settled. A record is resolved by looking at
 * what is actually on disk, never by what the interrupted call intended:
 *
 * - the requested version, or the version from before, is installed: the
 *   profile is coherent, drop the record;
 * - nothing is installed: the removal won, put the package back;
 * - some other version is installed: the user may have chosen it, so leave it
 *   alone and keep the record for the log instead of fighting them.
 */
export declare function repairInterruptedUpdates(options: RepairOptions): Promise<RepairReport>;
