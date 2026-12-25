import Database from 'better-sqlite3'

import { checkpointTruncateAssert } from '@main/data/db/restore/checkpoint'
import { ZHISHU_PROVIDER_ID } from '@shared/data/presets/zhishu'

/**
 * Signs the account out inside a backup's copy of the database: people hand backups to others or keep them on shared
 * drives, and the key would let anyone spend the balance. The site and account name stay, so after a restore the
 * login page already knows where to sign in.
 */
export function removeZhishuLogin(databasePath: string): void {
  const sqlite = new Database(databasePath, { fileMustExist: true })
  try {
    sqlite
      .prepare(`UPDATE user_provider SET api_keys = '[]', is_enabled = 0 WHERE provider_id = ?`)
      .run(ZHISHU_PROVIDER_ID)
    // Changed and deleted rows stay readable in the file's freed bytes, keys of earlier sign-ins included.
    // Rewriting the whole file is what drops them.
    sqlite.exec('VACUUM')
    // The archive takes the main file only once no change is left in a sidecar.
    checkpointTruncateAssert(sqlite)
  } finally {
    sqlite.close()
  }
}
