/** Version list shaping for the pre-upgrade compatibility picker (#1451). */
export type HostPreviewVersionSplit = {
    current: string | null;
    updatable: string[];
    history: string[];
};
export type HostPreviewVersionGroup = {
    line: string;
    versions: string[];
};
export declare function hostPreviewReleaseLine(version: string): string;
export type IncompatibleUpdateKind = 'fix' | 'fix-held' | 'still-bad' | 'update-unknown' | 'no-update' | 'unchecked';
export declare function incompatibleUpdateKind(item: {
    updateChecked?: boolean;
    updateVersion: string | null;
    afterUpdate: {
        status: string;
    } | null;
    heldUpdate?: {
        latest: string;
        until: string;
    } | null;
}): IncompatibleUpdateKind;
export declare function incompatibleUpdateSummary(kinds: readonly IncompatibleUpdateKind[]): 'fix' | 'held' | 'none' | 'unknown' | 'partial-unknown' | null;
/** `versions` is newest-first, as `/dsh-market/host-versions` already returns. */
export declare function splitHostPreviewVersions(versions: readonly string[], current: string | null): HostPreviewVersionSplit;
export declare function defaultHostPreviewTarget(versions: readonly string[], current: string | null): string;
export declare function groupHostPreviewVersions(versions: readonly string[]): HostPreviewVersionGroup[];
