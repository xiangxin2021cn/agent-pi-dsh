/**
 * What DSH's own fatal recovery leaves behind (#875).
 *
 * When a boot fails, the desktop shell offers a recovery prompt. Using it
 * runs `sanitizeProfile` in `@deepseek-ai/dsh-app-boot`, and that does not
 * edit the profile patch — it renames `cordis.patch.yml` to a
 * `<patch>.bak-<epoch ms>` sibling, writes a small default stub in its place,
 * and restores the bundle list it was handed. The app then comes up normally,
 * so from the outside there is no error at all: the stub looks exactly like a
 * patch that never had content, and the backup is an unlabelled file sitting
 * next to it with no timestamp a person would read. In the report that found
 * this, 22 KB of providers, models, model defaults and permission presets
 * vanished that way and nothing on screen said so.
 *
 * DSH core is the one destroying data, and the fix for that belongs upstream
 * (never overwrite a patch that has content; keep an unticked entry as a
 * disabled row instead of dropping it from `dsh.profile.bundles`). But the
 * promise the user was acting on is this page's — the market's own recovery
 * surface is the documented way back to a booting app — so the market carries
 * the detection and the way back.
 *
 * The shape this looks for is deliberately narrow: a sibling named exactly
 * `<patch name>.bak-<digits>`, holding rows, LARGER than the live patch, and
 * naming rows the live patch no longer has. A hand-edited file, the market's
 * own `.bak` shapes (`package.json.bak-asm` and friends), an older backup, or
 * a patch that simply lost a row are all outside this surface — the point is
 * to speak up only when the evidence is unambiguous, because a false alarm
 * here trains the user to ignore the one that matters.
 */
import { existsSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parsePatchFile, parsePatchText } from "./check.js";
import { readUserPatchState } from "./patch.js";
import { createProfileSnapshot, DEFAULT_MAX_SNAPSHOTS } from "./snapshot.js";
/**
 * The host's backup name: `<anything>.bak-<epoch ms>`. The stamp is what the
 * name carries, so it is read from there rather than from mtime — a copy or a
 * restore tool rewrites mtime, and `Date.now()` in the host's own
 * `sanitizeProfile` is what produced this name.
 */
const BACKUP_NAME_RE = /^(.+)\.bak-(\d{10,16})$/u;
/** Row ids a patch file declares — toggle/insert rows and config-only entries (#1401). */
function patchRowIds(patchPath) {
    const state = readUserPatchState(patchPath);
    const ids = new Set([...state.inserts, ...state.disables, ...state.forced]);
    const parsed = parsePatchFile(patchPath);
    if (parsed !== null) {
        for (const entry of parsed) {
            if (entry === null || typeof entry !== 'object')
                continue;
            const record = entry;
            if (typeof record.id === 'string' && record.id.trim() !== '')
                ids.add(record.id.trim());
            if (Array.isArray(record.insert)) {
                for (const item of record.insert) {
                    if (item !== null && typeof item === 'object' && typeof item.id === 'string') {
                        const insertedId = item.id.trim();
                        if (insertedId !== '')
                            ids.add(insertedId);
                    }
                }
            }
        }
    }
    return [...ids];
}
/**
 * Whether the live patch is the empty shell `sanitizeProfile` leaves behind
 * (missing after a crash between rename and stub write, blank/comment-only,
 * or an empty YAML list `[]`).
 *
 * Any live patch that carries real entries — including a normal config-only
 * patch with no `disabled:` or `insert:` rows (#1401) — or non-comment content
 * that does not parse as an empty list is NOT an empty shell.
 */
function isEmptyPatchShell(patchPath) {
    if (!existsSync(patchPath))
        return true;
    let text;
    try {
        text = readFileSync(patchPath, 'utf8');
    }
    catch {
        return false;
    }
    const hasCode = text.split(/\r?\n/u).some(line => {
        const trimmed = line.trim();
        return trimmed !== '' && !trimmed.startsWith('#');
    });
    if (!hasCode)
        return true;
    const parsed = parsePatchText(text);
    return parsed !== null && parsed.length === 0;
}
function statInfoOf(path) {
    try {
        const info = statSync(path);
        return { bytes: info.size, mtimeMs: Math.trunc(info.mtimeMs) };
    }
    catch {
        return { bytes: 0, mtimeMs: 0 };
    }
}
/**
 * Read the profile's recovery state. Never throws: a profile the market
 * cannot read is a profile with nothing to offer, not a broken request.
 */
export function readHostRecoveryView(patchPath) {
    const patchName = basename(patchPath);
    const directory = dirname(patchPath);
    const { bytes: currentBytes, mtimeMs: currentMtimeMs } = statInfoOf(patchPath);
    const currentRowIds = patchRowIds(patchPath);
    const liveIsEmptyShell = isEmptyPatchShell(patchPath);
    let names = [];
    try {
        names = readdirSync(directory);
    }
    catch { /* unreadable directory — no candidates */ }
    const backups = [];
    for (const name of names) {
        const match = BACKUP_NAME_RE.exec(name);
        if (match === null || match[1] !== patchName)
            continue;
        const path = join(directory, name);
        const rowIds = patchRowIds(path);
        // A file with no rows holds no configuration; listing it as a restore
        // point would only invite the user to restore nothing.
        if (rowIds.length === 0)
            continue;
        backups.push({ name, stamp: Number(match[2]), bytes: statInfoOf(path).bytes, rowIds });
    }
    backups.sort((left, right) => (right.stamp ?? 0) - (left.stamp ?? 0));
    const newest = backups[0];
    const lostRowIds = newest === undefined
        ? []
        : newest.rowIds.filter(id => !currentRowIds.includes(id));
    return {
        patchName,
        currentBytes,
        currentMtimeMs,
        currentRowIds,
        backups,
        lostRowIds,
        offerRestore: liveIsEmptyShell && newest !== undefined && lostRowIds.length > 0,
    };
}
/**
 * Put one backup back in place of the live patch.
 *
 * Three things happen in order, and each one is there for a reason:
 *
 * 1. a profile snapshot, so the restore is undoable the same way every other
 *    write on this page is (issue #98);
 * 2. the backup's bytes are written to a temp file first, so a write that
 *    fails leaves the live patch where it was, and an interrupted one cannot
 *    leave a half patch behind, which is the one outcome that would not boot;
 * 3. the live patch is RENAMED, never deleted — it is what the app is running
 *    with right now, and a user who restores the wrong backup must still find
 *    it there — and the temp file is renamed into its place. If that last
 *    rename fails, the live patch is moved back.
 *
 * The backup file itself is left where it is: it is the other copy of the
 * user's configuration, and this function has no business being the last
 * thing that ever held it.
 */
export function restoreHostRecoveryBackup(patchPath, profileDir, name, maxSnapshots = DEFAULT_MAX_SNAPSHOTS) {
    const view = readHostRecoveryView(patchPath);
    // The name is matched against the re-derived list, never used as a path.
    // Everything reaching the filesystem is a name this function just read off
    // the directory, so no caller input can steer a write.
    const backup = view.backups.find(entry => entry.name === name);
    if (backup === undefined)
        return { ok: false, error: `找不到备份 ${name}，它可能已经被移走或改名了。 / no such backup: ${name}` };
    const backupPath = join(dirname(patchPath), backup.name);
    let contents;
    try {
        contents = readFileSync(backupPath);
    }
    catch (error) {
        return { ok: false, error: `读不到备份 ${backup.name}：${messageOf(error)} — 文件可能没有权限或被占用。 / could not read the backup: ${messageOf(error)}` };
    }
    const captured = createProfileSnapshot(profileDir, maxSnapshots);
    if (!captured.ok) {
        // Refusing here is the honest failure: without a snapshot, this write
        // would be the only one on the page with no way back.
        return { ok: false, error: `恢复前没能存下快照，所以这次没有改动配置：${String(captured.error)} / refused to write without a snapshot: ${String(captured.error)}` };
    }
    // The temp file is written BEFORE the live patch moves: a write that fails
    // on a full disk or a file held by antivirus must leave the profile with
    // the patch it is running, not with none.
    const temp = `${patchPath}.restore-${process.pid}`;
    const dropTemp = () => {
        try {
            rmSync(temp, { force: true });
        }
        catch { /* not ours to remove (a directory) */ }
    };
    try {
        writeFileSync(temp, contents);
    }
    catch (error) {
        dropTemp();
        return { ok: false, error: `写入失败，所以这次没有改动：${messageOf(error)} / could not write the patch, nothing was changed: ${messageOf(error)}` };
    }
    let movedAside = null;
    if (existsSync(patchPath)) {
        movedAside = `${patchPath}.bak-${Date.now()}`;
        try {
            renameSync(patchPath, movedAside);
        }
        catch (error) {
            dropTemp();
            return { ok: false, error: `当前配置没能先改名保留，所以这次没有改动：${messageOf(error)} / could not move the current patch aside: ${messageOf(error)}` };
        }
    }
    try {
        renameSync(temp, patchPath);
    }
    catch (error) {
        dropTemp();
        if (movedAside !== null) {
            try {
                renameSync(movedAside, patchPath);
            }
            catch {
                return { ok: false, error: `写入失败，原配置留在 ${basename(movedAside)}：${messageOf(error)} / could not write the patch; the previous one is at ${basename(movedAside)}: ${messageOf(error)}` };
            }
        }
        return { ok: false, error: `写入失败，所以这次没有改动：${messageOf(error)} / could not write the patch, nothing was changed: ${messageOf(error)}` };
    }
    return {
        ok: true,
        snapshot: captured.snapshot?.id ?? null,
        restored: { name: backup.name, bytes: contents.length, rows: backup.rowIds.length },
    };
}
function messageOf(error) {
    return error instanceof Error ? error.message : String(error);
}
