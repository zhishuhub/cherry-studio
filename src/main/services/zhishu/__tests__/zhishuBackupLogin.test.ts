import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { setupTestDatabase } from '@test-helpers/db'
import Database from 'better-sqlite3'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { userModelTable } from '@data/db/schemas/userModel'
import { userProviderTable } from '@data/db/schemas/userProvider'
import { ZHISHU_PROVIDER_ID } from '@shared/data/presets/zhishu'

import { removeZhishuLogin } from '../zhishuBackupLogin'

const ACCOUNT_KEY = 'sk-account-secret-7f3a'

describe('removeZhishuLogin', () => {
  const dbh = setupTestDatabase({ wal: true })
  let dir: string

  /** What the backup copies: the database file alone, with everything folded into it. */
  const copyDatabase = () => {
    dbh.sqlite.pragma('wal_checkpoint(TRUNCATE)')
    const file = path.join(dir, 'cherrystudio.sqlite')
    copyFileSync(dbh.sqlite.name, file)
    return file
  }

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'zhishu-backup-login-'))
    dbh.db
      .insert(userProviderTable)
      .values([
        {
          providerId: ZHISHU_PROVIDER_ID,
          name: '智枢',
          apiKeys: [{ id: 'a', key: ACCOUNT_KEY, isEnabled: true }],
          providerSettings: { notes: 'https://site.test', oauthUsername: 'lin' },
          isEnabled: true,
          orderKey: 'a0'
        },
        {
          providerId: 'other',
          name: 'Other',
          apiKeys: [{ id: 'b', key: 'other-key', isEnabled: true }],
          isEnabled: true,
          orderKey: 'a1'
        }
      ])
      .run()
    dbh.db
      .insert(userModelTable)
      .values({
        id: `${ZHISHU_PROVIDER_ID}::gpt`,
        providerId: ZHISHU_PROVIDER_ID,
        modelId: 'gpt',
        name: 'GPT',
        capabilities: [],
        supportsStreaming: true,
        orderKey: 'a0'
      })
      .run()
  })

  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('leaves no trace of the account key and keeps where to sign in again', () => {
    const file = copyDatabase()
    expect(readFileSync(file).includes(ACCOUNT_KEY)).toBe(true)

    removeZhishuLogin(file)

    expect(readFileSync(file).includes(ACCOUNT_KEY)).toBe(false)
    // A sidecar would go into the archive next to the database.
    expect(readdirSync(dir)).toEqual(['cherrystudio.sqlite'])

    const sqlite = new Database(file)
    const db = drizzle({ client: sqlite, casing: 'snake_case' })
    const providers = db.select().from(userProviderTable).orderBy(userProviderTable.orderKey).all()
    const models = db.select().from(userModelTable).all()
    sqlite.close()
    expect(providers).toMatchObject([
      {
        providerId: ZHISHU_PROVIDER_ID,
        apiKeys: [],
        providerSettings: { notes: 'https://site.test', oauthUsername: 'lin' },
        isEnabled: false
      },
      { providerId: 'other', apiKeys: [{ key: 'other-key' }], isEnabled: true }
    ])
    // The models hang on the provider row, and the user's default model is one of them.
    expect(models).toMatchObject([{ id: `${ZHISHU_PROVIDER_ID}::gpt` }])
  })

  it('erases the key an earlier sign-out left behind in the file', () => {
    // The row grew, so it was written elsewhere on the page and its old bytes stayed as they were.
    dbh.db
      .update(userProviderTable)
      .set({ apiKeys: [], isEnabled: false, providerSettings: { oauthUsername: 'lin'.repeat(40) } })
      .where(eq(userProviderTable.providerId, ZHISHU_PROVIDER_ID))
      .run()
    const file = copyDatabase()
    expect(readFileSync(file).includes(ACCOUNT_KEY)).toBe(true)

    removeZhishuLogin(file)

    expect(readFileSync(file).includes(ACCOUNT_KEY)).toBe(false)
  })
})
