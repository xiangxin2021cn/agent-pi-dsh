/**
 * Preview installed plugins against a chosen DSH host version (#1451).
 *
 * Uses the same on-disk manifests and deriveHostCompatibility path as the
 * Installed tab. The target version is an input — conclusions are never cached.
 */
import { compareSemver, corePackageNames, isSemver } from "./check.js";
import { deriveHostCompatibility, manifestFacts, } from "./discovery-compatibility.js";
import { dshHostInfo } from "./dsh-install.js";
import { marketFetch } from "./net.js";
import { registryFor } from "./npmrc.js";
import { readInstalled, readInstalledManifest, readInstalledVersion } from "./profile.js";
import { activeRegion, routesFor } from "./regions.js";
import { isRegistryRangeSpec } from "./source-migration.js";
import { heldUpdateForRelease } from "./updates.js";
const DSH_PACKAGE = '@deepseek-ai/dsh';
const MAX_HOST_VERSIONS = 40;
const SELF_NAMES = new Set(['dshmarket', 'dsh-market']);
export function pluginUpdatePreview(installedVersion, latest, targetHostVersion, hostPackages) {
    if (latest === null || latest.version === null || !isSemver(latest.version)) {
        return { updateChecked: false, updateVersion: null, afterUpdate: null };
    }
    if (installedVersion === null
        || !isSemver(installedVersion)
        || compareSemver(latest.version, installedVersion) <= 0) {
        return { updateChecked: true, updateVersion: null, afterUpdate: null };
    }
    return {
        updateChecked: true,
        updateVersion: latest.version,
        afterUpdate: deriveHostCompatibility(latest, targetHostVersion, hostPackages),
    };
}
export async function previewInstalledAgainstHost(profile, profileDir, targetHostVersion, manifests, holdYoungReleases = false) {
    const runtime = dshHostInfo();
    const hostPackages = corePackageNames(runtime?.directory ?? null);
    const installed = readInstalled(profile, profileDir);
    const names = Object.keys(installed).filter(name => !SELF_NAMES.has(name));
    const registryNames = names.filter(name => isRegistryRangeSpec(installed[name] ?? ''));
    const registry = routesFor(activeRegion()).npmRegistry;
    const latestByName = manifests === undefined || registryNames.length === 0
        ? {}
        : await manifests.lookup(registryNames, registry, { record: false });
    const plugins = {};
    const holds = [];
    for (const name of names) {
        const installedVersion = readInstalledVersion(profile, name, profileDir);
        const manifest = readInstalledManifest(profile, name, profileDir);
        const current = manifest === null
            ? { status: 'unknown', basis: 'unavailable', requirement: null, declarations: [] }
            : deriveHostCompatibility(manifestFacts(manifest), targetHostVersion, hostPackages);
        const update = isRegistryRangeSpec(installed[name] ?? '')
            ? pluginUpdatePreview(installedVersion, latestByName[name] ?? null, targetHostVersion, hostPackages)
            : { updateChecked: false, updateVersion: null, afterUpdate: null };
        plugins[name] = { ...current, installedVersion, ...update, heldUpdate: null };
        if (holdYoungReleases && update.updateVersion !== null) {
            holds.push(heldUpdateForRelease(name, update.updateVersion, profile, profileDir).then(held => {
                plugins[name] = { ...plugins[name], heldUpdate: held };
            }));
        }
    }
    await Promise.all(holds);
    return {
        currentHostVersion: runtime?.version ?? null,
        targetHostVersion,
        plugins,
    };
}
export async function listHostVersions() {
    const current = dshHostInfo()?.version ?? null;
    const versions = new Set();
    if (current !== null && isSemver(current))
        versions.add(current);
    let registryReached = false;
    try {
        const registry = registryFor(DSH_PACKAGE, routesFor(activeRegion()).npmRegistry);
        const response = await marketFetch(`${registry}/${encodeURIComponent(DSH_PACKAGE)}`, {
            signal: AbortSignal.timeout(8000),
            headers: { accept: 'application/json', 'user-agent': 'dsh-market' },
        });
        if (response.ok) {
            registryReached = true;
            const body = await response.json();
            for (const tag of Object.values(body['dist-tags'] ?? {})) {
                if (typeof tag === 'string' && isSemver(tag))
                    versions.add(tag);
            }
            for (const version of Object.keys(body.versions ?? {})) {
                if (isSemver(version))
                    versions.add(version);
            }
        }
    }
    catch {
        // Offline: the picker still offers the running host.
    }
    const sorted = [...versions].sort((a, b) => compareSemver(b, a));
    return { current, versions: sorted.slice(0, MAX_HOST_VERSIONS), registryReached };
}
