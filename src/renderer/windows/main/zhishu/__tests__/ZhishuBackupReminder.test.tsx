// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MockUsePreferenceUtils } from '@test-mocks/renderer/usePreference'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import ZhishuBackupReminder from '../ZhishuBackupReminder'

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  update: { notice: null as { version: string; changelog: string } | null, postponed: false }
}))

vi.unmock('@cherrystudio/ui')
vi.mock('@renderer/ipc', () => ({ ipcApi: { request: mocks.request } }))
vi.mock('@renderer/services/toast', () => ({ toast: { success: mocks.success, error: mocks.error } }))
vi.mock('@renderer/hooks/useZhishuUpdateNotice', () => ({ useZhishuUpdateNotice: () => mocks.update }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => [key, ...Object.values(values ?? {})].join(' ')
  })
}))

const RECORD_KEY = 'zhishu.backup.reminder'
const record = () => JSON.parse(localStorage.getItem(RECORD_KEY) ?? '{}')
const firstOpened = (daysAgo: number) =>
  localStorage.setItem(RECORD_KEY, JSON.stringify({ firstOpenedAt: Date.now() - daysAgo * 24 * 60 * 60 * 1000 }))

describe('ZhishuBackupReminder', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    MockUsePreferenceUtils.resetMocks()
    mocks.update.notice = null
    mocks.request.mockImplementation(async (route: string) => {
      if (route === 'zhishu.suggest_backup_dir') return 'D:\\backups'
      if (route === 'file.select_folder') return 'E:\\mine'
      if (route === 'zhishu.turn_on_auto_backup') return 'ok'
      throw new Error(`Unexpected request: ${route}`)
    })
  })
  afterEach(cleanup)

  it('turns the daily backup on in the folder the user picked', async () => {
    firstOpened(4)
    render(<ZhishuBackupReminder />)
    expect(await screen.findByText('zhishu.backup.reminder_dir D:\\backups')).toBeVisible()

    await userEvent.click(screen.getByRole('button', { name: 'zhishu.backup.change_dir' }))
    expect(await screen.findByText('zhishu.backup.reminder_dir E:\\mine')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'zhishu.backup.turn_on' }))

    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('zhishu.backup.turned_on'))
    expect(mocks.request).toHaveBeenCalledWith('zhishu.turn_on_auto_backup', { dir: 'E:\\mine' })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('stays open and says why when the folder cannot be used', async () => {
    firstOpened(4)
    render(<ZhishuBackupReminder />)
    const turnOn = await screen.findByRole('button', { name: 'zhishu.backup.turn_on' })
    mocks.request.mockResolvedValue('unwritable')
    await userEvent.click(turnOn)

    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('zhishu.backup.problem_unwritable'))
    expect(screen.getByRole('status')).toBeInTheDocument()
  })

  it('goes away on "later" and remembers it', async () => {
    firstOpened(4)
    render(<ZhishuBackupReminder />)
    await userEvent.click(await screen.findByRole('button', { name: 'zhishu.backup.later' }))

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(record()).toMatchObject({ answers: 1 })
  })

  it('waits while it is too early, while another backup is on, and while the update card is up', async () => {
    firstOpened(1)
    render(<ZhishuBackupReminder />)
    cleanup()

    firstOpened(4)
    MockUsePreferenceUtils.setPreferenceValue('data.backup.webdav.auto_sync', true)
    render(<ZhishuBackupReminder />)
    cleanup()

    MockUsePreferenceUtils.setPreferenceValue('data.backup.webdav.auto_sync', false)
    mocks.update.notice = { version: '3.0.0', changelog: '' }
    render(<ZhishuBackupReminder />)
    await act(async () => undefined)

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(mocks.request).not.toHaveBeenCalled()
  })
})
