import path from 'node:path'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import type * as FileUtils from '@main/utils/file'
import { BACKUP_FILE_PREFIX } from '@shared/data/presets/zhishu'

const mocks = vi.hoisted(() => ({
  platform: { isWin: true },
  preferences: new Map<string, unknown>(),
  writes: [] as unknown[],
  statfs: vi.fn(),
  ensureDir: vi.fn(),
  hasWritePermission: vi.fn()
}))

vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  statfs: mocks.statfs
}))
vi.mock('@main/core/platform', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  get isWin() {
    return mocks.platform.isWin
  }
}))
vi.mock('@main/utils/file', async (importOriginal) => ({
  ...(await importOriginal<typeof FileUtils>()),
  ensureDir: mocks.ensureDir
}))
vi.mock('@main/utils/legacyFile', () => ({
  hasWritePermission: mocks.hasWritePermission,
  untildify: (dir: string) => dir
}))
vi.mock('@application', () => ({
  application: {
    getPath: (key: string) => path.resolve('/mock', key),
    get: () => ({
      get: (key: string) => mocks.preferences.get(key),
      set: async (key: string, value: unknown) => void mocks.writes.push([key, value]),
      setMultiple: async (values: Record<string, unknown>) => void mocks.writes.push(values)
    })
  }
}))

import { suggestBackupDir, turnOnAutoBackup } from '../zhishuAutoBackup'

const GB = 1024 ** 3
const documents = path.join(path.resolve('/mock', 'sys.documents'), BACKUP_FILE_PREFIX)
const secondDrive = path.join('D:\\', BACKUP_FILE_PREFIX)
const picked = path.resolve('/backups')

describe('zhishu daily backup', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.platform.isWin = true
    mocks.preferences.clear()
    mocks.writes.length = 0
    mocks.statfs.mockResolvedValue({ bavail: 50 * GB, bsize: 1 })
    mocks.ensureDir.mockResolvedValue(undefined)
    mocks.hasWritePermission.mockResolvedValue(true)
  })

  it('suggests the D: drive only when it is there and has room', async () => {
    await expect(suggestBackupDir()).resolves.toBe(secondDrive)
    mocks.statfs.mockResolvedValue({ bavail: GB, bsize: 1 })
    await expect(suggestBackupDir()).resolves.toBe(documents)
    mocks.statfs.mockRejectedValue(new Error('ENOENT'))
    await expect(suggestBackupDir()).resolves.toBe(documents)
    mocks.platform.isWin = false
    mocks.statfs.mockResolvedValue({ bavail: 50 * GB, bsize: 1 })
    await expect(suggestBackupDir()).resolves.toBe(documents)
  })

  it('keeps a folder the user already set up', async () => {
    mocks.preferences.set('data.backup.local.dir', picked)
    await expect(suggestBackupDir()).resolves.toBe(picked)
  })

  it('sets the folder last, which is what starts the first backup', async () => {
    await expect(turnOnAutoBackup(picked)).resolves.toBe('ok')
    expect(mocks.ensureDir).toHaveBeenCalledWith(picked)
    expect(mocks.writes).toEqual([
      {
        'data.backup.local.dir': '',
        'data.backup.local.auto_sync': true,
        'data.backup.local.sync_interval': 1440,
        'data.backup.local.max_backups': 3,
        'data.backup.local.skip_backup_file': true
      },
      ['data.backup.local.dir', picked]
    ])
  })

  it('never lowers how many backups the user keeps', async () => {
    mocks.preferences.set('data.backup.local.max_backups', 10)
    await turnOnAutoBackup(picked)
    expect(mocks.writes[0]).toMatchObject({ 'data.backup.local.max_backups': 10 })
  })

  it('changes nothing when the folder cannot be used', async () => {
    await expect(turnOnAutoBackup(path.resolve('/mock', 'app.userdata', 'x'))).resolves.toBe('app_data')
    await expect(turnOnAutoBackup(path.resolve('/mock', 'app.install'))).resolves.toBe('install_dir')
    mocks.hasWritePermission.mockResolvedValue(false)
    await expect(turnOnAutoBackup(picked)).resolves.toBe('unwritable')
    mocks.ensureDir.mockRejectedValue(new Error('EPERM'))
    await expect(turnOnAutoBackup(picked)).resolves.toBe('unwritable')
    expect(mocks.writes).toEqual([])
  })
})
