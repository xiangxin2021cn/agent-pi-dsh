import { type NpmPackument } from './release-candidates.ts';
export type DependencySection = 'dependencies' | 'optionalDependencies' | 'devDependencies';
export interface ManifestDriftAnchor {
    section: DependencySection;
    dep: string;
    spec: string;
}
export interface ReleaseBlocker {
    name: string;
    version: string;
    /** ISO time pnpm printed, or null when it printed none we can read. */
    publishedAt: string | null;
    /** ISO time the safety wait ends, or null when it cannot be worked out. */
    readyAt: string | null;
}
/** A blocker handed to the store, optionally anchored to a drifted manifest row (#1323). */
export interface LearnedReleaseBlocker extends ReleaseBlocker {
    manifest?: ManifestDriftAnchor;
}
/** One npm dependency in `package.json` that disagrees with `pnpm-lock.yaml` (#1323). */
export interface DriftedManifestDep {
    section: DependencySection;
    dep: string;
    pkgName: string;
    selector: string;
    manifestSpec: string;
}
/** How long a blocker with an unknown end time is believed (same as #961). */
export declare const UNKNOWN_BLOCKER_TTL_MS: number;
/**
 * Read the entries pnpm refused out of its violation output.
 * @param output - pnpm's combined stdout and stderr.
 * @param windowMs - the profile's effective wait, or null when it is unknown.
 * @param now - epoch ms, injectable for tests.
 * @returns one blocker per `name@version`; empty when the output names none.
 */
export declare function parseReleaseAgeBlockers(output: string, windowMs: number | null, now?: number): ReleaseBlocker[];
/**
 * Direct registry dependencies in `package.json` that differ from (or are
 * absent from) `pnpm-lock.yaml` (#1323).
 *
 * Returns empty when either file is absent or unreadable — inference only runs
 * when a real lockfile drift can be demonstrated from disk.
 */
export declare function findDriftedManifestDeps(dir: string): DriftedManifestDep[];
/**
 * Infer profile release-age blockers from drifted `package.json` entries when
 * pnpm fails with `ERR_PNPM_RESOLUTION_POLICY_VIOLATIONS_UNHANDLED` and prints
 * no package names (#1323).
 *
 * Fail-closed: only drifted/newly-added registry dependencies whose matching
 * versions are all confirmed inside `windowMs` (and not excluded by
 * `minimumReleaseAgeExclude`) are returned. Never throws.
 */
export declare function inferDriftedReleaseBlockers(dir: string, windowMs: number | null, options?: {
    now?: number;
    fetchPackument?: (name: string) => Promise<NpmPackument | null>;
}): Promise<LearnedReleaseBlocker[]>;
/** Remember what pnpm just refused, replacing whatever was known for this profile. */
export declare function recordReleaseBlockers(dir: string, blockers: readonly LearnedReleaseBlocker[], now?: number): void;
/** Forget every blocker of this profile (a mutation went through without a bypass). */
export declare function clearReleaseBlockers(dir: string): void;
/** Test seam: drop the in-memory copy so the next read comes from disk (a restart). */
export declare function forgetReleaseBlockerMemory(): void;
/**
 * The blockers that still hold, with the ended and the departed dropped.
 * A blocker ends at its time, or after {@link UNKNOWN_BLOCKER_TTL_MS} when
 * the time is unknown, or as soon as neither the lockfile nor its drifted
 * manifest declaration still holds it.
 */
export declare function activeReleaseBlockers(dir: string, now?: number): ReleaseBlocker[];
/** The one blocker to name: an unknown time first (nothing is certain), else the last to end. */
export declare function headlineBlocker(blockers: readonly ReleaseBlocker[]): ReleaseBlocker | null;
/** What the update route says when it declines to start (bilingual, `zh / en`). */
export declare function releaseBlockedMessage(blocker: ReleaseBlocker): string;
