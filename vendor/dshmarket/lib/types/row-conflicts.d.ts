/**
 * Install-time row-id conflict precheck (#1260).
 *
 * #1260: a third-party bundle whose `cordis.patch.yml` inserts a row with an
 * id the host's own layers already use (the reporter's patch re-declared
 * `plugin-manager`) installs cleanly, then the official page shows the plugin
 * as "required by the plugin manager", its switch and uninstall are refused,
 * and the host's own CLI rejects the profile. The existing compose/trial
 * preflight answers "will this profile boot", not "does this artifact claim a
 * row that belongs to the host", so nothing refuses that install.
 *
 * This module answers the second question before pnpm runs:
 *
 * - the candidate package's published tarball is read (the install route
 *   already downloads it for the rename check, #1012);
 * - every entry declared `insert:` is compared against the ids of loader rows
 *   that belong to in-box/official layers or to the host infrastructure chain;
 * - a readable conflict refuses the install; an unreadable artifact proves
 *   nothing, so it proceeds (a registry hiccup must never become a refusal).
 *
 * Update installs are deliberately not covered: an update replaces a package
 * the user already has, and refusing it would strand them on the old build.
 */
import { marketFetch } from './net.ts';
import type { CheckReport } from './check.ts';
/** One row id the candidate would insert that an existing row already owns. */
export interface RowIdConflict {
    rowId: string;
    /** What owns the existing row: an in-box bundle layer, or a host module. */
    owner: string;
}
/**
 * Ids of loader rows the host owns, mapped to a human-readable owner.
 *
 * A row is the host's when its layer is an in-box/official bundle (the
 * `bundles` list already classifies every layer) or when its module sits on
 * the host infrastructure chain (`isProtectedModule`, the same list the
 * toggle route refuses to write through). Rows written by the user's own
 * patch layers are explicitly not protected: the user may shape those.
 *
 * @param report - what `analyzeProfile()` composed for the live profile.
 */
export declare function protectedRowIds(report: Pick<CheckReport, 'bundles' | 'rows'>): Map<string, string>;
/**
 * The conflicts among `insertedIds` against the host's own row ids.
 *
 * Duplicates inside `insertedIds` count once — a patch that repeats its own
 * row is a different (and already-reported) defect, not two conflicts.
 */
export declare function findRowIdConflicts(insertedIds: readonly string[], protectedIds: ReadonlyMap<string, string>): RowIdConflict[];
/**
 * Patch file paths a package declares in its manifest, relative to the
 * package root. Accepts the one-or-a-list shape `dsh.bundle.patch` allows
 * (#792) and drops anything that would leave the package tree.
 */
export declare function declaredPatchPaths(manifest: unknown): string[];
export interface CandidateRowsDeps {
    /** Injected for tests; defaults to the market's own fetch. */
    fetchImpl?: typeof marketFetch;
    metaTimeoutMs?: number;
    tarballTimeoutMs?: number;
}
/**
 * Row ids the published release would insert, or null when that cannot be
 * read (fail-open: the caller proceeds with the install).
 *
 * @param base - registry base, no trailing slash.
 * @param pkg - npm package name.
 * @param version - exact version being installed, or null for `latest`.
 */
export declare function candidateInsertedIds(base: string, pkg: string, version: string | null, deps?: CandidateRowsDeps): Promise<string[] | null>;
