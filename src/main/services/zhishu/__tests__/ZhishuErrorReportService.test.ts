import process from 'node:process'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BaseService } from '@main/core/lifecycle'

const account = vi.hoisted(() => ({
  getStatus: vi.fn(() => ({ loggedIn: false })),
  reportError: vi.fn()
}))
vi.mock('../ZhishuAccountService', () => ({ zhishuAccountService: account }))
vi.mock('electron', () => ({ app: { isPackaged: true, on: vi.fn(), off: vi.fn() } }))

import { ZhishuErrorReportService } from '../ZhishuErrorReportService'

const REPORT = { kind: 'renderer_error', message: 'x is not a function', detail: '' }

describe('ZhishuErrorReportService', () => {
  let service: ZhishuErrorReportService

  beforeEach(async () => {
    vi.useFakeTimers()
    BaseService.resetInstances()
    account.reportError.mockReset().mockResolvedValue(true)
    service = new ZhishuErrorReportService()
    await service._doInit()
  })

  afterEach(async () => {
    await service._doStop()
    vi.useRealTimers()
  })

  it('sends an error once, and again after the sign-in when nobody was signed in', async () => {
    account.reportError.mockResolvedValueOnce(false)
    service.report(REPORT)
    await vi.advanceTimersByTimeAsync(0)

    service.report(REPORT)
    await vi.advanceTimersByTimeAsync(0)
    service.report(REPORT)
    expect(account.reportError).toHaveBeenCalledTimes(2)
  })

  it('leaves out requests the user stopped', () => {
    const listeners = process.listeners('unhandledRejection')
    const onRejection = listeners[listeners.length - 1]
    onRejection(new DOMException('This operation was aborted', 'AbortError'), Promise.resolve())
    expect(account.reportError).not.toHaveBeenCalled()

    onRejection(new Error('real fault'), Promise.resolve())
    expect(account.reportError).toHaveBeenCalledOnce()
  })
})
