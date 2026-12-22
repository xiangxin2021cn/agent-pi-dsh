/**
 * Preview installed plugins against a chosen DSH host version (#1451).
 *
 * Uses the same on-disk manifests and deriveHostCompatibility path as the
 * Installed tab. The target version is an input — conclusions are never cached.
 */
import { type DiscoveryManifestIndex, type HostCompatibility, type NpmManifestFacts } from './discovery-compatibility.ts';
export type InstalledHostPreviewPlugin = HostCompatibility & {
    installedVersion: string | null;
    updateChecked: boolean;
    updateVersion: string | null;
    afterUpdate: HostCompatibility | null;
    heldUpdate: {
        latest: string;
        until: string;
        estimated?: true;
    } | null;
};
export type InstalledHostPreview = {
    currentHostVersion: string | null;
    targetHostVersion: string;
    plugins: Record<string, InstalledHostPreviewPlugin>;
};
export declare function pluginUpdatePreview(installedVersion: string | null, latest: NpmManifestFacts | null, targetHostVersion: string, hostPackages: ReadonlySet<string>): Pick<InstalledHostPreviewPlugin, 'updateChecked' | 'updateVersion' | 'afterUpdate'>;
export declare function previewInstalledAgainstHost(profile: string, profileDir: string, targetHostVersion: string, manifests?: DiscoveryManifestIndex, holdYoungReleases?: boolean): Promise<InstalledHostPreview>;
export declare function listHostVersions(): Promise<{
    current: string | null;
    versions: string[];
    registryReached: boolean;
}>;
