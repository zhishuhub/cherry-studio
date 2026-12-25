import { statfs } from 'node:fs/promises'
import path from 'node:path'

import { application } from '@application'
import { loggerService } from '@logger'
import { isWin } from '@main/core/platform'
import { ensureDir, isSameOrInside } from '@main/utils/file'
import { hasWritePermission, untildify } from '@main/utils/legacyFile'
import { BACKUP_FILE_PREFIX } from '@shared/data/presets/zhishu'
import type { ZhishuAutoBackupResult } from '@shared/ipc/schemas/zhishu'
import { AbsoluteFilePathSchema } from '@shared/types/file'

const logger = loggerService.withContext('zhishuAutoBackup')

/** Chinese Windows machines usually have one, and it outlives a reinstall of Windows on C:. */
const SECOND_DRIVE = 'D:\\'
const MIN_FREE_BYTES = 5 * 1024 ** 3
const EVERY_DAY_MINUTES = 24 * 60
const KEEP_BACKUPS = 3

/**
 * Where automatic backups go unless the user picks another place: the folder already set up, else the D: drive when
 * it has room, else the documents folder. Nothing is opened yet: macOS asks the user before an app may do that.
 */
export async function suggestBackupDir(): Promise<string> {
  const current = application.get('PreferenceService').get('data.backup.local.dir')
  if (current) return path.resolve(untildify(current))
  const parent = isWin && (await hasRoomOnSecondDrive()) ? SECOND_DRIVE : application.getPath('sys.documents')
  return path.join(parent, BACKUP_FILE_PREFIX)
}

async function hasRoomOnSecondDrive(): Promise<boolean> {
  try {
    const { bavail, bsize } = await statfs(SECOND_DRIVE)
    return bavail * bsize >= MIN_FREE_BYTES
  } catch {
    // No such drive, or an empty disc or card reader.
    return false
  }
}

/** Turns on a daily backup into `dir`, created when missing; the first one runs right away. */
export async function turnOnAutoBackup(dir: string): Promise<ZhishuAutoBackupResult> {
  const directory = path.resolve(dir)
  // The same places the automatic backup itself refuses.
  if (isSameOrInside(directory, application.getPath('app.userdata'))) return 'app_data'
  if (isSameOrInside(directory, application.getPath('app.install'))) return 'install_dir'
  try {
    await ensureDir(AbsoluteFilePathSchema.parse(directory))
  } catch (error) {
    logger.warn('Creating the backup folder failed', error as Error)
    return 'unwritable'
  }
  if (!(await hasWritePermission(directory))) return 'unwritable'

  const preferences = application.get('PreferenceService')
  await preferences.setMultiple({
    'data.backup.local.dir': '',
    'data.backup.local.auto_sync': true,
    'data.backup.local.sync_interval': EVERY_DAY_MINUTES,
    'data.backup.local.max_backups': preferences.get('data.backup.local.max_backups') || KEEP_BACKUPS,
    // Conversations and settings only: a full copy a day would fill the disk.
    'data.backup.local.skip_backup_file': true
  })
  // Only a changed folder starts a backup at once; the other settings would first wait a whole day of running time.
  await preferences.set('data.backup.local.dir', directory)
  return 'ok'
}
