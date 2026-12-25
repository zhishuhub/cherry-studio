import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { setupTestDatabase } from '@test-helpers/db'
import { MockApplicationUtils } from '@test-mocks/main/application'
import Database from 'better-sqlite3'
import StreamZip from 'node-stream-zip'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Real fs-extra: the CommonJS exports object carries every function, the ESM namespace lists only some names.
vi.mock('fs-extra', async (importOriginal) => {
  const actual = (await importOriginal<{ default: Record<string, unknown> }>()).default
  return { ...actual, default: actual }
})

import { application } from '@application'
import { userProviderTable } from '@data/db/schemas/userProvider'
import { ZHISHU_PROVIDER_ID } from '@shared/data/presets/zhishu'

import { BackupManager } from '../LegacyBackupManager'

const ACCOUNT_KEY = 'sk-account-secret-7f3a'
const LAUNCH_HOMES = path.join('Agents', 'LaunchOverlays')
const DATABASE_NAME = 'cherrystudio.sqlite'

/** Every background writer the backup waits for, all of them idle. */
const idleWriter = () => ({
  pause: vi.fn(() => ({ dispose: vi.fn() })),
  drainInFlight: vi.fn(async () => ({ stragglerIds: [], settled: true }))
})

describe('BackupManager in the Zhishu build', () => {
  const dbh = setupTestDatabase({ wal: true })
  const getPath = vi.mocked(application.getPath)
  const originalGetPath = getPath.getMockImplementation()!
  let root: string
  let liveDatabase: string

  beforeEach(() => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    root = mkdtempSync(path.join(tmpdir(), 'zhishu-backup-'))
    const userData = path.join(root, 'userData')
    const data = path.join(userData, 'Data')
    mkdirSync(data, { recursive: true })
    writeFileSync(path.join(userData, 'cache.json'), '{}')

    dbh.db
      .insert(userProviderTable)
      .values({
        providerId: ZHISHU_PROVIDER_ID,
        name: '智枢',
        apiKeys: [{ id: 'a', key: ACCOUNT_KEY, isEnabled: true }],
        providerSettings: { notes: 'https://site.test', oauthUsername: 'lin' },
        isEnabled: true,
        orderKey: 'a0'
      })
      .run()
    dbh.sqlite.pragma('wal_checkpoint(TRUNCATE)')
    // What a coding tool opened in a terminal leaves there until the app quits.
    const launchHome = path.join(data, LAUNCH_HOMES, 'launch', 'home')
    mkdirSync(launchHome, { recursive: true })
    writeFileSync(path.join(launchHome, 'settings.json'), `{"env":{"ANTHROPIC_AUTH_TOKEN":"${ACCOUNT_KEY}"}}`)
    writeFileSync(path.join(data, 'notes.txt'), 'kept')

    liveDatabase = path.join(data, DATABASE_NAME)
    copyFileSync(dbh.sqlite.name, liveDatabase)

    const paths: Record<string, string> = {
      'app.userdata': userData,
      'app.userdata.data': data,
      'app.database.file': liveDatabase,
      'feature.agents.launch_overlays': path.join(data, LAUNCH_HOMES),
      'feature.backup.temp': path.join(root, 'staging'),
      'feature.backup.restore.file': path.join(data, 'restore-journal.json')
    }
    getPath.mockImplementation((key, file) => {
      const base = paths[key]
      if (!base) return originalGetPath(key, file)
      return file ? path.join(base, file) : base
    })
    MockApplicationUtils.setService('AgentLifecycleService', {
      ...idleWriter(),
      pauseIngress: vi.fn(() => ({ dispose: vi.fn() })),
      drainIngress: vi.fn(async () => ({ stragglerIds: [] })),
      pauseExecution: vi.fn(() => ({ dispose: vi.fn() })),
      listActiveWork: vi.fn(() => [])
    })
    MockApplicationUtils.setService('AiStreamManager', { ...idleWriter(), hasLiveStreams: vi.fn(() => false) })
    MockApplicationUtils.setService('CacheService', { flushPersistForBackup: vi.fn() })
    for (const name of [
      'JobManager',
      'AgentJobsService',
      'ArtifactBackfillService',
      'McpTaskService',
      'McpEventSubscriptionService'
    ]) {
      MockApplicationUtils.setService(name, idleWriter())
    }
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    MockApplicationUtils.resetServices()
    getPath.mockImplementation(originalGetPath)
    rmSync(root, { recursive: true, force: true })
  })

  // Anyone holding the archive could spend the balance, and nothing else notices when an upstream merge drops the call
  // that signs the copy out.
  it.each([
    ['full', false],
    ['slim', true]
  ])('puts no account key into a %s backup and leaves the live database alone', async (_name, slim) => {
    const archive = await new BackupManager().backup(null, 'backup.zip', path.join(root, 'out'), slim)

    const zip = new StreamZip.async({ file: archive })
    const extracted = path.join(root, 'extracted.sqlite')
    try {
      const names = Object.keys(await zip.entries())
      expect(names.filter((name) => name.includes('.sqlite'))).toEqual([`Data/${DATABASE_NAME}`])
      expect(names.some((name) => name.includes('LaunchOverlays'))).toBe(false)
      expect(names.includes('Data/notes.txt')).toBe(!slim)
      await zip.extract(`Data/${DATABASE_NAME}`, extracted)
    } finally {
      await zip.close()
    }

    expect(readFileSync(extracted).includes(ACCOUNT_KEY)).toBe(false)
    const sqlite = new Database(extracted)
    const row = sqlite
      .prepare('SELECT api_keys, is_enabled FROM user_provider WHERE provider_id = ?')
      .get(ZHISHU_PROVIDER_ID)
    sqlite.close()
    expect(row).toEqual({ api_keys: '[]', is_enabled: 0 })
    expect(readFileSync(liveDatabase).includes(ACCOUNT_KEY)).toBe(true)
  })
})
