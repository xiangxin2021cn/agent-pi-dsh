/**
 * Local-folder profile backup (#1336): write and read a single canonical
 * backup file (`dsh-profile-backup.json`) inside a user-chosen local directory
 * (e.g. a Syncthing, Nutstore, or Qsync sync folder) so backups stay synced
 * across machines without giving the market any cloud credentials.
 *
 * Security boundaries:
 * - The remembered directory path lives under `<DSH_HOME>/dsh-market/local-backup.json`
 *   (outside the profile, mode 0600), so exported backups never carry machine paths.
 * - The target directory must already exist, be absolute (after `~` expansion),
 *   and must not be a filesystem root.
 * - The backup file name is fixed (`dsh-profile-backup.json`) and symlinks at
 *   that target path are refused on both write and read.
 * - Writes go through a same-directory temp file + rename (0600) so sync tools
 *   never upload a half-written file.
 */
import { type ProfileBackup } from './backup.ts';
export declare const LOCAL_BACKUP_FILENAME = "dsh-profile-backup.json";
export interface LocalBackupConfig {
    dir: string;
    lastBackupAt?: string;
}
export interface LocalBackupState {
    dir: string | null;
    hasFile: boolean;
    lastBackupAt: string | null;
}
export declare class LocalBackupError extends Error {
    readonly code: 'invalid-path' | 'not-found' | 'not-directory' | 'not-writable' | 'symlink' | 'no-backup' | 'too-large' | 'invalid-backup';
    constructor(code: LocalBackupError['code'], message: string);
}
export declare function localBackupConfigFile(home?: string): string;
/** Validate a user-supplied local folder path and return its canonical absolute path. */
export declare function validateLocalBackupDir(rawDir: unknown, options?: {
    requireWritable?: boolean;
}): string;
export declare function readLocalBackupConfig(file?: string): LocalBackupConfig | null;
export declare function clearLocalBackupConfig(file?: string): void;
export declare function readLocalBackupState(file?: string): LocalBackupState;
export declare function saveLocalBackupDir(rawDir: unknown, file?: string): LocalBackupState;
export declare function writeLocalFolderBackup(rawDir: unknown, backup: ProfileBackup, configFile?: string): {
    dir: string;
    file: string;
    lastBackupAt: string;
};
export declare function readLocalFolderBackup(rawDir: unknown): {
    dir: string;
    file: string;
    backup: ProfileBackup;
};
