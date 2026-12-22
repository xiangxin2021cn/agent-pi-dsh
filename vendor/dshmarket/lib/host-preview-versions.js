/** Version list shaping for the pre-upgrade compatibility picker (#1451). */
export function hostPreviewReleaseLine(version) {
    return version.replace(/-.*$/u, '');
}
export function incompatibleUpdateKind(item) {
    if (item.afterUpdate?.status === 'compatible') {
        return item.heldUpdate != null ? 'fix-held' : 'fix';
    }
    if (item.updateVersion !== null) {
        return item.afterUpdate?.status === 'incompatible' ? 'still-bad' : 'update-unknown';
    }
    return item.updateChecked === true ? 'no-update' : 'unchecked';
}
export function incompatibleUpdateSummary(kinds) {
    if (kinds.length === 0)
        return null;
    if (kinds.some(kind => kind === 'fix'))
        return 'fix';
    if (kinds.some(kind => kind === 'fix-held'))
        return 'held';
    if (kinds.every(kind => kind === 'unchecked'))
        return 'unknown';
    if (kinds.some(kind => kind === 'unchecked' || kind === 'update-unknown'))
        return 'partial-unknown';
    return 'none';
}
/** `versions` is newest-first, as `/dsh-market/host-versions` already returns. */
export function splitHostPreviewVersions(versions, current) {
    if (current === null || current === '') {
        return { current: null, updatable: [...versions], history: [] };
    }
    const index = versions.indexOf(current);
    if (index < 0) {
        return {
            current,
            updatable: versions.filter(version => version !== current),
            history: [],
        };
    }
    return {
        current,
        updatable: versions.slice(0, index),
        history: versions.slice(index + 1),
    };
}
export function defaultHostPreviewTarget(versions, current) {
    const split = splitHostPreviewVersions(versions, current);
    if (split.updatable.length > 0)
        return split.updatable[0];
    if (split.current !== null)
        return split.current;
    return versions[0] ?? '';
}
export function groupHostPreviewVersions(versions) {
    const groups = [];
    const byLine = new Map();
    for (const version of versions) {
        const line = hostPreviewReleaseLine(version);
        let group = byLine.get(line);
        if (group === undefined) {
            group = { line, versions: [] };
            byLine.set(line, group);
            groups.push(group);
        }
        group.versions.push(version);
    }
    return groups;
}
