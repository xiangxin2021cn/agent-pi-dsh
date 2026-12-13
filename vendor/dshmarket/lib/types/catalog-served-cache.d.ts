/**
 * Disk copy of the catalog the origin last confirmed (#1338).
 *
 * This is the same validator the in-memory `served` snapshot carries — etag,
 * last-modified, or npm version — plus the body it identified. A restart may
 * read it back and ask the origin "still this?" It is never an answer by
 * itself: a failed origin is still a failure, and a file named like the
 * catalog must not be mistaken for one (so this directory is not `plugins.json`).
 *
 * Slots are keyed by source (`npm:registry/pkg` or `url:…`), not by download
 * region. A validator issued by one origin must not be offered to another.
 * The on-disk envelope stores only a SHA-256 of that key, never the URL
 * itself: a `DSHM_REGISTRY_URL` with embedded credentials must not land in
 * cleartext under DSH_HOME.
 */
export declare const SERVED_SCHEMA = "dsh-market/catalog-served/v1";
/** Orphan `.tmp-*` older than this are removed on the next read or write. */
export declare const SERVED_TMP_STALE_MS: number;
export interface ServedRecord {
    key: string;
    etag: string | null;
    modified: string | null;
    version: string | null;
    data: unknown;
}
/** Test hook. Production writes do not consult this. */
export declare function setServedWritesFailForTests(fail: boolean): void;
/** Test hook. Production forgets do not consult this. */
export declare function setServedForgetFailForTests(fail: boolean): void;
/**
 * Test hook: `null` means unrestricted reads; a Set is the allowlist after a
 * failed forget (empty until a later write re-admits a key).
 */
export declare function servedReadableKeysForTests(): Set<string> | null;
/**
 * Test hook: point the cache at a throwaway directory. `null` restores the
 * default. Bumps the generation so any write aimed at the previous root is
 * abandoned before it can land under a real `~/.dsh`.
 */
export declare function setServedCacheRootForTests(root: string | null): void;
export declare function servedCacheDir(): string;
/** Full SHA-256 of the source key — what the file stores instead of the URL. */
export declare function servedKeyHash(key: string): string;
/** The file for one source. The name is a hash prefix, never `plugins.json`. */
export declare function servedSnapshotPath(key: string): string;
/**
 * Drop temp files left by a killed write. Only this directory, only names
 * containing `.tmp-`, and only when older than {@link SERVED_TMP_STALE_MS} —
 * an in-flight write from this process must not be deleted.
 */
export declare function sweepStaleServedTemps(dir?: string, now?: number): number;
/** Drop a slot that will never become usable, so the next start does not re-read it. */
export declare function discardServed(key: string): void;
/**
 * The snapshot for `key`, or null when missing, corrupt, or belonging to
 * another slot. A present-but-unusable file is deleted so a restart does not
 * pay another 20 MB read for the same miss.
 */
export declare function readServed(key: string): ServedRecord | null;
/**
 * Remember a confirmed snapshot without blocking the load that produced it.
 * The write is deferred past the current microtask turn so the caller can
 * return the catalog before stringify / disk IO begin. A disk error is logged
 * and swallowed: the caller already has the catalog.
 */
export declare function scheduleServedWrite(record: ServedRecord): void;
/** Wait until scheduled writes have settled. Tests use this; loads do not. */
export declare function flushServedWrites(): Promise<void>;
/**
 * Drop every slot. In-flight writes from before this call do not land.
 * If the directory cannot be removed, only keys rewritten after this call
 * in this process become readable again — leftover files must not keep
 * answering conditional requests after the caller asked to forget. The
 * shield does not survive a restart (see `readableKeys` above).
 */
export declare function forgetServedAll(): void;
