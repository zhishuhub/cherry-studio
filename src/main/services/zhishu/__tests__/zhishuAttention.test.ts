import { EventEmitter } from 'node:events'

import { MockApplicationUtils } from '@test-mocks/main/application'
import { app } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ isMac: false, focused: false, enabled: true }))
vi.mock('electron', () => ({ app: { dock: { bounce: vi.fn() } } }))
vi.mock('@main/core/platform', () => ({
  get isMac() {
    return mocks.isMac
  }
}))
vi.mock('@main/utils/fullChromeWindows', () => ({
  getFullChromeWindowInfos: () => [{ isFocused: mocks.focused }]
}))

import { flashZhishuTaskbar } from '../zhishuAttention'

describe('flashZhishuTaskbar', () => {
  let window: EventEmitter & { flashFrame: ReturnType<typeof vi.fn> }

  beforeEach(() => {
    Object.assign(mocks, { isMac: false, focused: false, enabled: true })
    vi.mocked(app.dock!.bounce).mockClear()
    window = Object.assign(new EventEmitter(), { flashFrame: vi.fn() })
    MockApplicationUtils.setService('PreferenceService', { get: () => mocks.enabled })
    MockApplicationUtils.setService('WindowManager', { getWindowsByType: () => [window] })
  })
  afterEach(() => MockApplicationUtils.resetServices())

  it('flashes until the user comes back, however many approvals are waiting', () => {
    flashZhishuTaskbar()
    flashZhishuTaskbar()
    expect(window.listenerCount('focus')).toBe(1)
    expect(window.flashFrame).toHaveBeenLastCalledWith(true)
    window.emit('focus')
    expect(window.flashFrame).toHaveBeenLastCalledWith(false)
    expect(window.listenerCount('focus')).toBe(0)
  })

  it.each([
    ['the app is in front', { focused: true }],
    ['the user switched the notification off', { enabled: false }]
  ])('stays quiet when %s', (_case, state) => {
    Object.assign(mocks, state)
    flashZhishuTaskbar()
    expect(window.flashFrame).not.toHaveBeenCalled()
  })

  it('bounces the Dock icon on macOS', () => {
    mocks.isMac = true
    flashZhishuTaskbar()
    expect(app.dock!.bounce).toHaveBeenCalledWith('informational')
    expect(window.flashFrame).not.toHaveBeenCalled()
  })
})
