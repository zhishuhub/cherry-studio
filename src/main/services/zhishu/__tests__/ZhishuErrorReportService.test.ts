import process from 'node:process'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BaseService } from '@main/core/lifecycle'

const account = vi.hoisted(() => ({
  getStatus: vi.fn(() => ({ loggedIn: false })),
  reportError: vi.fn()
}))
vi.mock('../ZhishuAccountService', () => ({ zhishuAccountService: account }))
const electron = vi.hoisted(() => ({
  app: { isPackaged: true, on: vi.fn(), off: vi.fn(), getAppMetrics: vi.fn() },
  webContents: { getAllWebContents: vi.fn() }
}))
vi.mock('electron', () => electron)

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

  it('sends a failed painting also when it repeats, up to ten an hour, and leaves room for crashes', async () => {
    const painting = { message: 'Input image exceeds pixel limit', detail: '' }
    account.reportError.mockRejectedValueOnce(new Error('offline'))
    for (let i = 0; i < 12; i++) service.reportPaintingFailure(painting)
    await vi.advanceTimersByTimeAsync(0)
    expect(account.reportError).toHaveBeenCalledTimes(10)
    expect(account.reportError).toHaveBeenLastCalledWith({ kind: 'painting_failed', ...painting })

    service.report(REPORT)
    expect(account.reportError).toHaveBeenLastCalledWith(REPORT)

    electron.app.getAppMetrics.mockReturnValue([])
    electron.webContents.getAllWebContents.mockReturnValue([])
    await vi.advanceTimersByTimeAsync(3_600_000)
    service.reportPaintingFailure(painting)
    expect(account.reportError).toHaveBeenCalledTimes(12)
  })

  describe('a window that ran out of memory', () => {
    const MAIN = { pid: process.pid, memory: { workingSetSize: 1, privateBytes: 500 * 1024 } }
    const contents = { id: 7, isDestroyed: () => false, getOSProcessId: () => 42, getURL: () => 'file:///index.html' }
    const crash = () => {
      const [, onGone] = electron.app.on.mock.calls.findLast(([event]) => event === 'render-process-gone')!
      onGone({}, contents, { reason: 'oom', exitCode: -536870904 })
      return account.reportError.mock.lastCall![0]
    }

    beforeEach(() => {
      electron.webContents.getAllWebContents.mockReturnValue([contents])
      Object.assign(process, { getSystemMemoryInfo: () => ({ free: 2048 * 1024, swapFree: 300 * 1024 }) })
    })

    afterEach(() => {
      Reflect.deleteProperty(process, 'getSystemMemoryInfo')
    })

    it('is reported with how its memory grew and what the computer had left', async () => {
      let used = 0
      electron.app.getAppMetrics.mockImplementation(() => [
        MAIN,
        { pid: 42, memory: { workingSetSize: 1, privateBytes: used * 1024 } }
      ])
      for (let minute = 1; minute <= 130; minute++) {
        used = minute * 10
        await vi.advanceTimersByTimeAsync(60_000)
      }
      electron.app.getAppMetrics.mockReturnValue([MAIN, { pid: 43, memory: { workingSetSize: 100 * 1024 } }])

      expect(crash()).toEqual({
        kind: 'renderer_crash',
        message: 'oom (exit code -536870904)',
        detail: [
          'file:///index.html',
          '窗口开了 130 分钟',
          '窗口内存（每小时，MB）：10 610 1210',
          '窗口内存（崩溃前每分钟，MB）：1210 1220 1230 1240 1250 1260 1270 1280 1290 1300',
          '主进程 500 MB，其余进程合计 100 MB',
          '电脑空闲内存 2048 MB，还能申请 300 MB'
        ].join('\n')
      })
    })

    it('is reported also when the figures cannot be read', () => {
      electron.app.getAppMetrics.mockImplementation(() => {
        throw new Error('not available')
      })
      expect(crash()).toMatchObject({ kind: 'renderer_crash', detail: 'file:///index.html' })
    })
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
