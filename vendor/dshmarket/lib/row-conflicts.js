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
import { parsePatchRows } from "./profile.js";
import { absoluteTarballUrl, tarFileReaderAsync } from "./catalog-npm.js";
import { marketFetch } from "./net.js";
import { registryFor } from "./npmrc.js";
import { isProtectedModule } from "./patch.js";
/** The tar entry npm gives the package manifest. */
const MANIFEST_ENTRY = 'package/package.json';
/** The conventional patch file a bundle may ship without declaring it. */
const CONVENTIONAL_PATCH_ENTRY = 'package/cordis.patch.yml';
/** Cap precheck tarball downloads so giant binary packages fail open instead of stalling or OOMing. */
const MAX_PRECHECK_TARBALL_BYTES = 20 * 1024 * 1024;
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
export function protectedRowIds(report) {
    const officialLayers = new Set(report.bundles.filter(bundle => bundle.kind === 'official').map(bundle => bundle.name));
    const protectedIds = new Map();
    for (const row of report.rows) {
        if (row.layer === 'user-patch' || row.layer === 'home-patch')
            continue;
        let owner = null;
        if (officialLayers.has(row.layer)) {
            owner = row.layer;
        }
        else if (isProtectedModule(row.name)) {
            owner = row.name ?? row.layer;
        }
        if (owner !== null)
            protectedIds.set(row.id, owner);
    }
    return protectedIds;
}
/**
 * The conflicts among `insertedIds` against the host's own row ids.
 *
 * Duplicates inside `insertedIds` count once — a patch that repeats its own
 * row is a different (and already-reported) defect, not two conflicts.
 */
export function findRowIdConflicts(insertedIds, protectedIds) {
    const conflicts = [];
    for (const rowId of new Set(insertedIds)) {
        const owner = protectedIds.get(rowId);
        if (owner !== undefined)
            conflicts.push({ rowId, owner });
    }
    return conflicts;
}
/**
 * Patch file paths a package declares in its manifest, relative to the
 * package root. Accepts the one-or-a-list shape `dsh.bundle.patch` allows
 * (#792) and drops anything that would leave the package tree.
 */
export function declaredPatchPaths(manifest) {
    if (typeof manifest !== 'object' || manifest === null)
        return [];
    const bundle = manifest.dsh?.bundle;
    const declared = bundle?.patch;
    const values = typeof declared === 'string' ? [declared] : Array.isArray(declared) ? declared : [];
    const paths = [];
    for (const value of values) {
        if (typeof value !== 'string')
            continue;
        const cleaned = value.replace(/\\/gu, '/').replace(/^\.\//u, '');
        // A patch file cannot be an absolute path or climb out of the package:
        // the host reads declared paths relative to the package directory, and a
        // `../` entry would let a package name a file in its parent.
        if (cleaned === '' || cleaned.startsWith('/') || cleaned.split('/').includes('..'))
            continue;
        if (!paths.includes(cleaned))
            paths.push(cleaned);
    }
    return paths;
}
/** Row ids one patch text inserts; empty when the text is not a row list. */
function insertedIdsOf(text) {
    try {
        return parsePatchRows(text).insertedIds;
    }
    catch {
        return [];
    }
}
/**
 * Row ids the published release would insert, or null when that cannot be
 * read (fail-open: the caller proceeds with the install).
 *
 * @param base - registry base, no trailing slash.
 * @param pkg - npm package name.
 * @param version - exact version being installed, or null for `latest`.
 */
export async function candidateInsertedIds(base, pkg, version, deps = {}) {
    const fetchImpl = deps.fetchImpl ?? marketFetch;
    const registry = registryFor(pkg, base);
    try {
        const metaRes = await fetchImpl(`${registry}/${encodeURIComponent(pkg)}/${version ?? 'latest'}`, {
            signal: AbortSignal.timeout(deps.metaTimeoutMs ?? 8_000),
            headers: { accept: 'application/json', 'user-agent': 'dsh-market' },
        });
        if (!metaRes.ok)
            return null;
        const meta = (await metaRes.json());
        const tarball = typeof meta.dist?.tarball === 'string' ? meta.dist.tarball : null;
        if (tarball === null)
            return null;
        const tarRes = await fetchImpl(absoluteTarballUrl(tarball, registry), {
            signal: AbortSignal.timeout(deps.tarballTimeoutMs ?? 15_000),
        });
        if (!tarRes.ok)
            return null;
        const declaredSize = Number(tarRes.headers.get('content-length'));
        if (Number.isFinite(declaredSize) && declaredSize > MAX_PRECHECK_TARBALL_BYTES)
            return null;
        const raw = Buffer.from(await tarRes.arrayBuffer());
        if (raw.byteLength > MAX_PRECHECK_TARBALL_BYTES)
            return null;
        const read = await tarFileReaderAsync(raw);
        const ids = new Set();
        const manifestBytes = read(MANIFEST_ENTRY);
        let declared = [];
        if (manifestBytes !== null) {
            try {
                declared = declaredPatchPaths(JSON.parse(manifestBytes.toString('utf8')));
            }
            catch {
                return null;
            }
        }
        const entries = [...declared.map(path => `package/${path}`), CONVENTIONAL_PATCH_ENTRY];
        for (const entry of entries) {
            const bytes = read(entry);
            if (bytes === null)
                continue;
            for (const id of insertedIdsOf(bytes.toString('utf8')))
                ids.add(id);
        }
        return [...ids];
    }
    catch {
        // A registry that cannot be read is not a verdict on the package.
        return null;
    }
}
