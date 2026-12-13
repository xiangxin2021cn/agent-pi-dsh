/**
 * Reading the plugin catalog out of a published npm package.
 *
 * The catalog's own host is the thing being worked around. `plugins.json` is
 * served from GitHub Pages, and the public GitHub proxies that make GitHub
 * usable from mainland China refuse any hostname that is not github.com's
 * own — measured: the project domain comes back 403. So the file cannot be
 * carried through the same route as everything else while it lives there.
 *
 * Published to npm it can be. Every China npm mirror already carries it, it
 * is the same infrastructure the plugins themselves arrive on, and it needs
 * no service that did not already have to work. It also gains a version
 * number, which the origin never had: a catalog build that ships bad data
 * can be rolled back instead of only being fixed forwards.
 *
 * Mirrors rewrite `dist.tarball` to point at themselves, so following that
 * field is what keeps the download on the mirror rather than bouncing back
 * to the origin registry — verified against the Tencent mirror, which serves
 * its own host in that field.
 */
/**
 * `dist.tarball` as an absolute URL.
 *
 * A registry behind a path prefix — Nexus, Verdaccio, a reverse proxy — may
 * answer that field as a relative path (`/dsh-plugin-catalog/-/…`). pnpm
 * resolves it against the registry; passing it straight to `fetch` threw
 * "Failed to parse URL" instead, the npm source dropped out of the list, and
 * the market read the catalog from somewhere else without saying so (#1117).
 *
 * Relative resolution follows the URL rules: a value starting with `/` is
 * root-relative and a bare path is relative to the registry's own directory,
 * which is where the registry serves it from. Nothing is rewritten when the
 * field is already absolute.
 */
export declare function absoluteTarballUrl(tarball: string, registry: string): string;
/**
 * One file's bytes from a gzipped tar, or null when it is not in there.
 *
 * @param gz - the gzipped tarball.
 * @param wanted - the exact entry name, npm-style (`package/plugins.json`).
 */
export declare function fileFromTarball(gz: Buffer, wanted: string): Buffer | null;
/**
 * Async variant that decompresses on libuv's worker pool so a multi-megabyte
 * catalog tarball does not stall the host Node event loop (#1338).
 */
export declare function fileFromTarballAsync(gz: Buffer, wanted: string): Promise<Buffer | null>;
/**
 * A reader over one decompressed tarball, for callers that need several
 * entries out of the same download (#1260).
 *
 * The row-id precheck reads the package manifest and then the patch files the
 * manifest names; calling `fileFromTarballAsync` per file would gunzip the
 * same multi-megabyte artifact several times. Decompressing once and asking
 * for entries afterwards keeps the check off the install's critical path.
 *
 * @param gz - the gzipped tarball.
 * @returns a lookup: exact entry name → bytes, or null when absent.
 */
export declare function tarFileReaderAsync(gz: Buffer): Promise<(wanted: string) => Buffer | null>;
/**
 * The catalog carried by a published package, and the version it came from.
 *
 * The version doubles as the cache validator — a better one than an ETag,
 * because it is meaningful to a human reading a log and it is the thing a
 * rollback would change.
 *
 * @param registry - registry base, no trailing slash.
 * @param pkg - package name.
 * @param known - a version already held, to skip re-downloading.
 * @returns the parsed JSON and its version, or `{ version, data: null }` when
 *   the published version is the one already held.
 * @throws when the package, the tarball or the file inside it cannot be read.
 */
export declare function catalogFromPackage(registry: string, pkg: string, known?: string, 
/** The entry to extract; the catalog package carries `plugins.json`, companions theirs. */
file?: string): Promise<{
    version: string;
    data: unknown | null;
}>;
/**
 * One file out of a package's newest tarball, or null when it cannot be read
 * (#1012).
 *
 * The install route asks a package what it declares before it installs it: a
 * rename can only be detected from the rows the artifact carries, not from
 * the name it was published under. A failed read is not a verdict — the
 * caller treats null as "not declared", because a registry hiccup must never
 * become a refusal to install.
 *
 * @param registry - registry base, no trailing slash.
 * @param pkg - package name.
 * @param file - exact entry name inside the tarball (`package/cordis.patch.yml`).
 */
export declare function packageFileFromRegistry(base: string, pkg: string, file: string): Promise<Buffer | null>;
