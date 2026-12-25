// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { UpdateInfo } from 'builder-util-runtime'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { cacheService } from '@data/CacheService'
import { ShellTabBarActions } from '@renderer/components/layout/ShellTabBarActions'
import { popup } from '@renderer/services/popup'
import { DefaultSharedCache, DefaultUseCache } from '@shared/data/cache/cacheSchemas'

import ZhishuUpdateCard from '../ZhishuUpdateCard'

const mocks = vi.hoisted(() => ({
  platform: { isWin: true },
  ipcRequest: vi.fn(),
  openAppPage: vi.fn()
}))

vi.unmock('@data/CacheService')
vi.unmock('@data/hooks/useCache')
vi.unmock('@cherrystudio/ui')

vi.mock(import('@renderer/utils/platform'), async (importOriginal) => ({
  ...(await importOriginal()),
  get isWin() {
    return mocks.platform.isWin
  }
}))
vi.mock('@renderer/ipc', () => ({ ipcApi: { request: mocks.ipcRequest }, useIpcOn: vi.fn() }))
vi.mock('@renderer/services/zhishuAppPage', () => ({ openZhishuAppPage: mocks.openAppPage }))
vi.mock('@renderer/components/GlobalSearch/GlobalSearchPopup', () => ({
  default: { show: vi.fn() },
  preloadGlobalSearchPanel: vi.fn()
}))
vi.mock('@renderer/components/layout/UserAccountMenu', () => ({
  UserAccountMenu: () => null,
  useAccountTrigger: vi.fn()
}))
vi.mock('@renderer/components/command', () => ({
  CommandTooltip: ({ children }: { children: ReactNode }) => children
}))
vi.mock('@renderer/components/WindowControls', () => ({ WindowControls: () => null }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

const CHANGELOG = '- 修复：智能体写长文件时中断\n- 改进：提示改成大白话'

function finishDownload(): void {
  const info = { version: '2.2.5-zs.13', releaseNotes: CHANGELOG } as UpdateInfo
  act(() =>
    cacheService.setShared('app.dist.update_status', {
      ...DefaultSharedCache['app.dist.update_status'],
      available: true,
      downloaded: true,
      info
    })
  )
}

function renderWindow(): void {
  render(
    <>
      <ShellTabBarActions />
      <ZhishuUpdateCard />
    </>
  )
}

const button = (name: string) => screen.queryByRole('button', { name })

describe('ZhishuUpdateCard', () => {
  beforeEach(() => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        cache: { broadcastSync: vi.fn(), onSync: vi.fn(), getAllShared: vi.fn(async () => ({})) }
      }
    })
    cacheService.set('app.dist.update_state', { ...DefaultUseCache['app.dist.update_state'] })
    cacheService.set('zhishu.site_update', null)
    cacheService.setShared('app.dist.update_status', { ...DefaultSharedCache['app.dist.update_status'] })
    mocks.platform.isWin = true
    mocks.ipcRequest.mockReset().mockResolvedValue(undefined)
    mocks.openAppPage.mockReset().mockResolvedValue(undefined)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('tells Windows users once the installer is downloaded, and restarts to install it', async () => {
    renderWindow()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    finishDownload()

    expect(screen.getByRole('status')).toHaveTextContent('v2.2.5-zs.13')
    expect(screen.getByText('修复：智能体写长文件时中断')).toBeInTheDocument()
    expect(screen.getByText('改进：提示改成大白话')).toBeInTheDocument()
    expect(mocks.ipcRequest).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'zhishu.update.restart' }))
    await waitFor(() => expect(mocks.ipcRequest).toHaveBeenLastCalledWith('app.updater.quit_and_install'))
    expect(popup.confirm).not.toHaveBeenCalled()
  })

  it('asks before a restart that would interrupt a task, and folds away when the user waits for it', async () => {
    mocks.ipcRequest.mockImplementation(async (route: string) => route === 'zhishu.has_running_tasks')
    vi.mocked(popup.confirm).mockResolvedValueOnce(false)
    renderWindow()
    finishDownload()

    await userEvent.click(screen.getByRole('button', { name: 'zhishu.update.restart' }))
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
    expect(popup.confirm).toHaveBeenCalledOnce()
    expect(mocks.ipcRequest).not.toHaveBeenCalledWith('app.updater.quit_and_install')

    await userEvent.click(screen.getByRole('button', { name: 'zhishu.update.pill_restart' }))
    await userEvent.click(screen.getByRole('button', { name: 'zhishu.update.restart' }))
    await waitFor(() => expect(mocks.ipcRequest).toHaveBeenLastCalledWith('app.updater.quit_and_install'))
  })

  it('updates all the same when it cannot be told whether tasks are running', async () => {
    mocks.ipcRequest.mockImplementation(async (route: string) => {
      if (route === 'zhishu.has_running_tasks') throw new Error('No answer')
    })
    renderWindow()
    finishDownload()

    await userEvent.click(screen.getByRole('button', { name: 'zhishu.update.restart' }))
    await waitFor(() => expect(mocks.ipcRequest).toHaveBeenLastCalledWith('app.updater.quit_and_install'))
  })

  it('folds into a labelled tab bar button on "later" and comes back from it', async () => {
    renderWindow()
    finishDownload()
    expect(button('zhishu.update.pill_restart')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'zhishu.update.later' }))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'zhishu.update.pill_restart' }))
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(button('zhishu.update.pill_restart')).not.toBeInTheDocument()
  })

  it('asks the site on macOS and sends the user there to download', async () => {
    mocks.platform.isWin = false
    mocks.ipcRequest.mockResolvedValue({
      current: '2.2.5-zs.12',
      latest: '2.2.5-zs.13',
      updateAvailable: true,
      changelog: CHANGELOG,
      pageUrl: 'https://site.test/apps/zsgzt262'
    })
    renderWindow()

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('v2.2.5-zs.13'))
    expect(mocks.ipcRequest).toHaveBeenCalledExactlyOnceWith('zhishu.check_update')
    expect(button('zhishu.update.restart')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'zhishu.update.download' }))
    expect(mocks.openAppPage).toHaveBeenCalledOnce()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(button('zhishu.update.pill_download')).toBeInTheDocument()
  })

  it('stays quiet on macOS while this version is the latest', async () => {
    mocks.platform.isWin = false
    mocks.ipcRequest.mockResolvedValue({
      current: '2.2.5-zs.13',
      latest: '2.2.5-zs.13',
      updateAvailable: false,
      changelog: '',
      pageUrl: ''
    })
    renderWindow()

    await waitFor(() => expect(mocks.ipcRequest).toHaveBeenCalledOnce())
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(button('zhishu.update.pill_download')).not.toBeInTheDocument()
  })
})
