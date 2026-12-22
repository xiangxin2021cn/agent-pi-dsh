/**
 * Access to the curated list from awesome-dsh-plugin.com. Each new load
 * revalidates the catalog with its source.
 */
import { BODY_STALL_TIMEOUT_MS, HEADERS_TIMEOUT_MS, readBodyWhileProgressing } from "./body-progress.js";
import { logEvent } from "./log.js";
import { configuredProxy, marketFetch } from "./net.js";
import { catalogFromPackage } from "./catalog-npm.js";
import { discardServed, forgetServedAll, readServed, scheduleServedWrite, } from "./catalog-served-cache.js";
import { activeRegion, catalogSourcesFor, routesFor } from "./regions.js";
import { NPM_NAME_RE } from "./sources.js";
import { catalogConfig, forgetExtraCatalogs, loadExtra, mergeSources, PUBLIC_LABEL, } from "./catalogs.js";
/**
 * How long a successful catalog load may take before it leaves a line behind.
 *
 * A load that fails already documents itself: the thrown message carries the
 * elapsed time and the attempt count. A load that SUCCEEDS carries nothing,
 * so a market that took forty seconds and one that took two produce the same
 * export — "(none — the buffer starts empty on every start)" — and a report
 * cannot tell them apart (#1181: thirteen seconds, twenty, forty on the same
 * machine, five minutes on the run that failed, all with an empty session).
 * The threshold sits above any healthy load, so the ordinary case stays quiet.
 */
const SLOW_CATALOG_MS = 5_000;
/**
 * Category ids for one catalog entry, de-duplicated in declaration order.
 *
 * Catalog JSON is an external input, so malformed array members are omitted
 * here and an entry with no usable category is rejected by `asRegistry`.
 */
export function pluginCategories(plugin) {
    const values = Array.isArray(plugin.category) ? plugin.category : [plugin.category];
    const categories = [];
    const seen = new Set();
    for (const value of values) {
        if (typeof value !== 'string' || value === '' || seen.has(value))
            continue;
        seen.add(value);
        categories.push(value);
    }
    return categories;
}
/**
 * Former npm names for one catalog entry, normalized (#1012).
 *
 * Catalog JSON is external input, so a malformed declaration is dropped
 * rather than trusted: only syntactically valid npm names survive, an entry
 * may not list itself (its own `npm` or `name`), and duplicates collapse in
 * declaration order. Cross-entry rules — a former name that is still live
 * elsewhere, or two entries claiming one former name — cannot be judged per
 * entry; the validator enforces them for the catalog, and
 * `findCatalogRename` fails closed on ambiguity at runtime.
 */
export function pluginPreviousNpm(plugin) {
    const declared = plugin.previousNpm;
    const values = Array.isArray(declared) ? declared : declared === undefined || declared === null ? [] : [declared];
    const own = new Set([plugin.name.toLowerCase()]);
    if (typeof plugin.npm === 'string' && plugin.npm !== '')
        own.add(plugin.npm.toLowerCase());
    const names = [];
    const seen = new Set();
    for (const value of values) {
        if (typeof value !== 'string' || value === '' || !NPM_NAME_RE.test(value))
            continue;
        const key = value.toLowerCase();
        if (own.has(key) || seen.has(key))
            continue;
        seen.add(key);
        names.push(value);
    }
    return names;
}
/**
 * The catalog we were last served, with the validator identifying it.
 *
 * This is NOT the cache that was removed, and the difference is the whole
 * point. That cache SKIPPED the request for an hour and answered from
 * memory — it asserted freshness without ever asking. This asks the origin
 * on each new load; concurrent readers share that validation. The validator
 * lets the origin answer "still the same" (304) instead of resending a megabyte.
 * `data` below is only returned after the origin confirms it is current.
 *
 * Snapshots are kept per source key so a multi-source public list does not
 * force a disk re-read of every earlier origin just because the last success
 * was a fallback.
 *
 * This map is only the public `fetchCatalog` path (official URL / catalog npm
 * package — typically 1–3 keys per region). User and policy catalogs go
 * through `loadExtra` and a separate in-memory cache; they do not add entries
 * here and are not bounded by `MAX_USER_CATALOGS`. `forgetCatalog()` clears
 * the map when the region or catalog configuration changes.
 *
 * The same snapshots are also written under DSH_HOME (#1338), because the
 * catalog is now ~20 MB and a restart otherwise pays a full download every
 * time. Disk does not skip the request and it is not a fallback: a restart
 * still asks the origin, and a failure is still a failure. A write that
 * fails is logged and ignored — the load that just succeeded must not
 * become an error because the disk was full. The file is not named
 * `plugins.json`, so it cannot be mistaken for the catalog itself.
 */
const servedByKey = new Map();
let pendingCatalog = null;
// Each new load or explicit reset supersedes the previous cache writer.
let catalogRevision = 0;
/** Identity of a catalog source, for scoping the validator to its origin. */
function sourceKey(source) {
    return source.kind === 'npm' ? `npm:${source.registry}/${source.pkg}` : `url:${source.url}`;
}
/** A parsed catalog, or a thrown explanation of why it is not one. */
function asRegistry(value) {
    const data = value;
    if (!Array.isArray(data.plugins) || data.plugins.length === 0)
        throw new Error('the catalog came back empty');
    const plugins = data.plugins.map((plugin, index) => {
        const category = pluginCategories(plugin);
        if (category.length === 0)
            throw new Error(`catalog plugin ${String(index)} carries no usable category`);
        const previousNpm = pluginPreviousNpm(plugin);
        // An entry with nothing usable to declare looks exactly like one that
        // declared nothing, so the field stays absent rather than becoming [].
        if (previousNpm.length === 0) {
            const { previousNpm: _declared, ...rest } = plugin;
            return { ...rest, category };
        }
        return { ...plugin, category, previousNpm };
    });
    return applyAgentPiUniverPolicy({ ...data, plugins });
}
/**
 * Drop the validator and detach any earlier load, so the next call starts an
 * unconditional request. Earlier callers can still receive their own result.
 */
export function forgetCatalog() {
    servedByKey.clear();
    pendingCatalog = null;
    pendingMerged = null;
    lastMerged = null;
    forgetExtraCatalogs();
    // Bump before touching disk so an in-flight publish cannot reinstate memory
    // even when clearing the directory throws (read-only home, Windows lock).
    catalogRevision += 1;
    forgetServedAll();
}
/**
 * Drop only the in-memory snapshot, leaving the disk copy in place.
 *
 * Tests use this to stand in for a process restart. {@link forgetCatalog}
 * also deletes the disk copy, which is what a user retry must do.
 */
export function resetServedMemoryForTests() {
    servedByKey.clear();
    pendingCatalog = null;
    pendingMerged = null;
    lastMerged = null;
}
/**
 * The catalog, revalidated on each new load. Discovery and the update check
 * share a revalidation while it is in flight for the same configured sources.
 *
 * There used to be three answers here — live, a one-hour in-memory cache,
 * and a snapshot bundled into the npm package — and only the first was
 * correct. The other two were indistinguishable from it on screen, so a
 * machine that could not reach the registry browsed the publish-time file
 * (839 entries against 1367 live, and frozen forever for anyone on an older
 * release), while a machine that COULD reach it still saw an hour-old
 * listing of a catalog that grows by ~250 entries a day.
 *
 * For a catalog, stale is not a degraded answer, it is a wrong one: a plugin
 * published this morning reads as "does not exist". So there is one source
 * now, and a failure is a failure — the caller reports it and offers a
 * retry, which is a state the user can act on. In particular a network
 * failure is NEVER answered from a previous snapshot: an origin that cannot
 * be reached has not confirmed anything, and quietly handing back the last
 * catalog would rebuild exactly the fallback this replaced.
 * @throws when the catalog cannot be fetched or does not look like one.
 */
function loadPublicCatalog(region) {
    const ownSources = routesFor(region).catalog.length;
    const catalogSources = catalogSourcesFor(region);
    const key = JSON.stringify([region, ownSources, catalogSources.map(sourceKey)]);
    if (pendingCatalog?.key === key)
        return pendingCatalog.result;
    const revision = ++catalogRevision;
    const result = fetchCatalog(region, ownSources, catalogSources, revision).finally(() => {
        if (revision === catalogRevision)
            pendingCatalog = null;
    });
    pendingCatalog = { key, result };
    return result;
}
/** Every source failed (or the only one did): the message for the page, and what each source said. */
export class CatalogLoadError extends Error {
    sources;
    constructor(message, sources) {
        super(message);
        this.name = 'CatalogLoadError';
        this.sources = sources;
    }
}
let pendingMerged = null;
/** The last merge, reused while none of its inputs changed (callers key caches on the object). */
let lastMerged = null;
/**
 * The catalog, revalidated on each new load: the public catalog plus whatever
 * the organization's policy and the user added.
 *
 * With nothing configured this IS {@link loadPublicCatalog} — the same
 * requests, the same object — which is the promise that a user with no policy
 * and no extra catalogs sees no change. Otherwise every source is read on its
 * own, in parallel: one that fails costs the user that source and is reported
 * in `sources`, never the others.
 * @throws when nothing could be loaded; {@link CatalogLoadError} carries the per-source detail.
 */
export function loadRegistry(region = activeRegion()) {
    const config = catalogConfig();
    if (!config.active)
        return loadPublicCatalog(region);
    const key = JSON.stringify([region, config.signature]);
    if (pendingMerged?.key === key)
        return pendingMerged.result;
    const result = loadMerged(region, config).finally(() => {
        if (pendingMerged?.result === result)
            pendingMerged = null;
    });
    pendingMerged = { key, result };
    return result;
}
async function loadMerged(region, config) {
    const publicLoad = config.publicEnabled
        ? loadPublicCatalog(region).then(registry => ({ registry }), (error) => ({ error }))
        : null;
    const extras = await Promise.all(config.extras.map(source => loadExtra(source)));
    const publicResult = publicLoad === null ? null : await publicLoad;
    const publicRegistry = publicResult !== null && 'registry' in publicResult ? publicResult.registry : null;
    const publicInfo = {
        id: 'public',
        kind: 'public',
        label: PUBLIC_LABEL,
        where: '',
        status: publicResult === null ? 'off' : publicRegistry !== null ? 'ok' : 'failed',
        count: publicRegistry?.plugins.length ?? 0,
        skipped: 0,
        locked: config.policy.publicCatalog === false,
        ...(publicResult !== null && 'error' in publicResult
            ? { error: { code: 'network', detail: (publicResult.error instanceof Error ? publicResult.error.message : String(publicResult.error)).slice(0, 400) } }
            : {}),
    };
    const loaded = extras.filter(extra => extra.registry !== null);
    if (publicRegistry === null && loaded.length === 0) {
        const sources = [...(publicResult === null ? [] : [publicInfo]), ...extras.map(extra => extra.info)];
        // The public catalog's own explanation reads best when it is the only
        // source there is; otherwise name the first thing that broke.
        const message = publicResult !== null && 'error' in publicResult && config.extras.length === 0
            ? (publicResult.error instanceof Error ? publicResult.error.message : String(publicResult.error))
            : sources.map(source => `${source.id}: ${source.error?.code ?? 'off'}${source.error?.detail ? ` ${source.error.detail}` : ''}`).join(' · ');
        throw new CatalogLoadError(message === '' ? 'no catalog is available' : message, sources);
    }
    const inputs = [publicRegistry, ...extras.map(extra => extra.registry)];
    const stamp = JSON.stringify([config.policy.allow, config.policy.deny, config.policy.pins, publicInfo, extras.map(extra => extra.info)]);
    if (lastMerged !== null && lastMerged.allow === stamp
        && lastMerged.inputs.length === inputs.length && lastMerged.inputs.every((value, index) => value === inputs[index])) {
        return lastMerged.out;
    }
    const out = mergeSources({
        publicRegistry,
        publicInfo: publicResult === null ? null : publicInfo,
        extras,
        allow: config.policy.allow,
        deny: config.policy.deny,
        pins: config.policy.pins,
    });
    lastMerged = { inputs, allow: stamp, out };
    return out;
}
/**
 * The snapshot this source may revalidate, from memory or from disk.
 *
 * Read inside the source loop, not once for the whole list: the first source
 * can fail and a later one still have a saved body. A disk record is parsed
 * again here; a shape that is no longer a catalog is a miss, not an error,
 * and the unusable file is discarded so the next start does not re-read it.
 */
function reusableFor(key) {
    const memory = servedByKey.get(key);
    if (memory !== undefined)
        return memory;
    const disk = readServed(key);
    if (disk === null)
        return null;
    try {
        const snapshot = {
            key: disk.key,
            etag: disk.etag,
            modified: disk.modified,
            version: disk.version,
            data: asRegistry(disk.data),
        };
        servedByKey.set(key, snapshot);
        return snapshot;
    }
    catch {
        discardServed(key);
        return null;
    }
}
/** True when the origin left something a restart can send back as a validator. */
function hasValidator(snapshot) {
    return snapshot.etag != null || snapshot.modified != null || snapshot.version != null;
}
/** Remember a body the origin just confirmed. `persist` is false when the disk copy is already that body. */
function publishServed(revision, snapshot, persist) {
    if (revision !== catalogRevision)
        return;
    servedByKey.set(snapshot.key, snapshot);
    // A 200 with no etag, last-modified, or npm version cannot be revalidated
    // after a restart — writing ~20 MB would only pay for a full download later.
    if (!persist || !hasValidator(snapshot))
        return;
    const record = {
        key: snapshot.key,
        etag: snapshot.etag,
        modified: snapshot.modified,
        version: snapshot.version,
        data: snapshot.data,
    };
    scheduleServedWrite(record);
}
async function fetchCatalog(region, ownSources, catalogSources, revision) {
    const started = Date.now();
    let last;
    let attempts = 0;
    /**
     * Every source that failed, in order (#750).
     *
     * Only the LAST failure used to be reported, so a primary source that was
     * DNS-blocked, refused, or answering 404 disappeared from the message as
     * soon as the fallback failed too: the user was told about the mirror they
     * never chose (and can do nothing about) and not about the one that broke
     * first. Which source said what IS the diagnosis here — the two fail for
     * different reasons, and usually only one of them is worth acting on.
     */
    const failures = [];
    // Sources in order, each a fallback for the one before it. The catalog is
    // the FIRST request the market makes, so a mirror that has gone down must
    // mean a slow market rather than an empty one — the list ends at the
    // address that has always worked.
    //
    // The list runs one entry past the region's own sources on purpose (#891):
    // the region probe measures the npm registry, so it cannot see a network
    // where npm is fast and the catalog's host is blocked — and the region is
    // decided once and persisted. The catalog's published package, on the
    // registry the probe just proved reachable, is the repair that needs
    // neither the probe nor the decision to change.
    for (const [sourceIndex, source] of catalogSources.entries()) {
        const key = sourceKey(source);
        // Once per source, not once per attempt. A retry must not parse the
        // saved catalog a second time before the origin has answered.
        const reusable = reusableFor(key);
        const servedBy = (data) => {
            if (sourceIndex >= ownSources) {
                logEvent('warn', 'registry', `catalog: the ${region} sources did not answer; read the catalog package from ${key} instead (#891)`);
            }
            // Success is silent by default, which is what makes a slow one
            // undiagnosable: the export says the same thing whether the market
            // appeared in two seconds or in forty (#1181). One line above the
            // threshold, none below it.
            const elapsed = Date.now() - started;
            if (elapsed >= SLOW_CATALOG_MS) {
                logEvent('info', 'registry', `catalog: ${key} answered in ${(elapsed / 1000).toFixed(1)}s after ${String(attempts)} request attempt(s)`);
            }
            return data;
        };
        // Two attempts each. A catalog fetch crossing a long, lossy path fails
        // transiently often enough that one retry is worth more than the second
        // or two it costs — and with nothing behind this call any more, a
        // transient failure is a market with no plugins in it.
        for (let attempt = 0; attempt < 2; attempt++) {
            attempts += 1;
            try {
                // A validator only ever goes back to the source that issued it.
                // Carried across a region switch it could earn a "not modified" from
                // an origin whose body we have never seen.
                if (source.kind === 'npm') {
                    const { version, data } = await catalogFromPackage(source.registry, source.pkg, reusable?.version ?? undefined);
                    // `data === null` means the published version is the one in hand.
                    if (data === null && reusable !== null) {
                        publishServed(revision, { key, etag: null, modified: null, version, data: reusable.data }, false);
                        return servedBy(reusable.data);
                    }
                    if (data === null)
                        throw new Error('the catalog package reported no change with nothing to reuse');
                    const parsed = asRegistry(data);
                    publishServed(revision, { key, etag: null, modified: null, version, data: parsed }, true);
                    return servedBy(parsed);
                }
                // ETag first: it is exact, while a date has one-second resolution and
                // a catalog republished twice within the same second would validate
                // as unchanged. Only one is sent — an origin given both must satisfy
                // both, which turns a weak ETag match into an unnecessary 200.
                const headers = {};
                if (reusable?.etag != null)
                    headers['if-none-match'] = reusable.etag;
                else if (reusable?.modified != null)
                    headers['if-modified-since'] = reusable.modified;
                // Headers and body run on different clocks. The fixed budget covers
                // only the wait for the response to START; the body itself is read
                // under a stall watchdog, because the catalog takes longer than any
                // honest fixed budget on a slow link, and "bytes still moving" is the
                // one signal that separates slow from stuck.
                const controller = new AbortController();
                const headersDeadline = setTimeout(() => {
                    controller.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
                }, HEADERS_TIMEOUT_MS);
                let res;
                try {
                    res = await marketFetch(source.url, { signal: controller.signal, headers });
                }
                finally {
                    clearTimeout(headersDeadline);
                }
                if (res.status === 304) {
                    // Only reachable when we sent a validator, so `reusable` is present.
                    // Guarded anyway: answering a 304 with nothing to reuse would
                    // otherwise surface as a confusing parse error on an empty body.
                    if (reusable === null)
                        throw new Error('the catalog answered "not modified" with nothing to revalidate');
                    publishServed(revision, {
                        key,
                        etag: reusable.etag,
                        modified: reusable.modified,
                        version: null,
                        data: reusable.data,
                    }, false);
                    return servedBy(reusable.data);
                }
                if (!res.ok)
                    throw new Error(`HTTP ${String(res.status)}`);
                const data = asRegistry(JSON.parse(new TextDecoder().decode(await readBodyWhileProgressing(res, BODY_STALL_TIMEOUT_MS))));
                publishServed(revision, {
                    key, etag: res.headers.get('etag'), modified: res.headers.get('last-modified'), version: null, data,
                }, true);
                return servedBy(data);
            }
            catch (error) {
                last = error;
                failures.push({
                    source: sourceKey(source),
                    reason: error instanceof Error ? error.message : String(error),
                });
            }
        }
        // Every source here is a fallback for the one before it, so this failure
        // may never reach the screen: the market reads the catalog from the next
        // source and looks fine, while a mirror this person configured and cannot
        // see failing stays broken (#1117). One line per source per load — the
        // full list is still in the thrown message when everything fails.
        const ownFailure = failures.findLast(failure => failure.source === key);
        if (ownFailure !== undefined && sourceIndex + 1 < catalogSources.length) {
            logEvent('warn', 'registry', `catalog: ${key} failed, reading from a later source — ${ownFailure.reason.slice(0, 200)}`);
        }
    }
    throw new Error(describeFetchFailure(last, Date.now() - started, attempts, failures));
}
/**
 * A catalog failure with the facts needed to classify it, in the message
 * itself.
 *
 * The market shows this string and the log export carries it, so it is the
 * whole of what a bug report will contain. "The operation was aborted due to
 * timeout" alone cannot distinguish a slow link from a blocked one from a
 * proxy this process cannot use — and Node's `fetch` ignores HTTP_PROXY
 * entirely (measured on Node 25), so a machine whose only route out is a
 * proxy fails here every time while every other tool on it works.
 */
export function describeFetchFailure(error, elapsedMs, attempts = 2, failures = []) {
    const reason = error instanceof Error ? error.message : String(error);
    const proxy = configuredProxy();
    const parts = [`${reason} (${String(Math.round(elapsedMs / 1000))}s, ${String(attempts)} attempts)`];
    if (proxy !== null) {
        parts.push(`tried through the configured proxy ${proxy.replace(/\/\/[^@]*@/u, '//***@')}`);
    }
    // The sources that failed BEFORE the last one, so the primary's own reason
    // survives into the message instead of being replaced by the fallback's
    // (#750). One entry per source, reasons clipped: this lands in a banner, and
    // the first reason is usually the only actionable one.
    const earlier = failures.slice(0, -1);
    if (earlier.length > 0) {
        parts.push(`earlier: ${earlier.map(entry => `${entry.source} — ${entry.reason.slice(0, 160)}`).join(' · ')}`);
    }
    return parts.join(' · ');
}
export function applyAgentPiUniverPolicy(registry) {
    const office = { name: 'dsh-univer-office', owner: 'dream-num', url: 'https://github.com/dream-num/dsh-univer-office', npm: 'dsh-univer-office', category: 'tools', install: 'dsh plugin --profile tender add dsh-univer-office@0.8.2', added: '2026-09-16', description: { zh: '官方 Office 插件，可按需安装。已验证版本 0.8.2。支持创建、编辑和预览文档、表格及演示文稿。', en: 'Official Office plugin available on demand (reviewed version 0.8.2) for creating, editing and previewing docs, sheets and slides.' } };
    const plugins = registry.plugins.map(plugin => plugin.name === office.name || plugin.npm === office.npm ? { ...plugin, description: office.description } : plugin);
    if (!plugins.some(plugin => plugin.name === office.name || plugin.npm === office.npm))
        plugins.push(office);
    return { ...registry, count: plugins.length, plugins };
}
