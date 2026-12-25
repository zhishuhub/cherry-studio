import { MockApplicationUtils } from '@test-mocks/main/application'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { application } from '@application'
import { BaseService, Emitter } from '@main/core/lifecycle'
import { EMPTY_ZHISHU_BALANCE } from '@shared/data/presets/zhishuTopUp'

const account = vi.hoisted(() => ({ getStatus: vi.fn(), getBalance: vi.fn(), getSetupGift: vi.fn() }))
vi.mock('../ZhishuAccountService', () => ({ zhishuAccountService: account }))
vi.mock('@main/i18n', () => ({ t: (key: string) => key }))

import { bumpZhishuAccountEpoch } from '../zhishuAccountEpoch'
import { ZhishuBalanceReminderService } from '../ZhishuBalanceReminderService'

const balance = (display: string, low = false) => ({ ...EMPTY_ZHISHU_BALANCE, display, low })

/** Noon in UTC, which the tests run in: the day does not turn halfway. */
const NOW = Date.UTC(2026, 11, 24, 12)

describe('ZhishuBalanceReminderService', () => {
  const broadcast = vi.mocked(application.get('IpcApiService').broadcast)
  const publish = vi.mocked(application.get('NotificationService').publish)
  let completed: Emitter<unknown>
  let service: ZhishuBalanceReminderService

  beforeEach(async () => {
    vi.useFakeTimers({ now: NOW })
    vi.clearAllMocks()
    BaseService.resetInstances()
    completed = new Emitter()
    MockApplicationUtils.setService('AiStreamManager', {
      onConversationCompleted: completed.event,
      onConversationUnsuccessful: new Emitter().event
    })
    account.getStatus.mockReturnValue({ loggedIn: true })
    account.getBalance.mockReset().mockResolvedValue(balance('$5.00'))
    account.getSetupGift.mockReset().mockResolvedValue({ status: 'claimed', amountDisplay: '$5.00', deadline: 0 })
    service = new ZhishuBalanceReminderService()
    await service._doInit()
  })

  afterEach(async () => {
    await service._doStop()
    MockApplicationUtils.resetServices()
    vi.useRealTimers()
  })

  it('reads the balance once after answers that end together and tells every window', async () => {
    completed.fire({})
    completed.fire({})
    await vi.advanceTimersByTimeAsync(10_000)
    expect(account.getBalance).toHaveBeenCalledOnce()
    expect(broadcast).toHaveBeenCalledExactlyOnceWith('zhishu.balance_changed', balance('$5.00'))
    expect(publish).not.toHaveBeenCalled()
  })

  // One key a day: the notification store ignores a second record with the same key, a dismissed one included.
  it('warns right after the answer that used the balance up', async () => {
    account.getBalance.mockResolvedValue(balance('$0.40', true))
    completed.fire({})
    await vi.advanceTimersByTimeAsync(10_000)
    expect(publish).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ eventKey: 'zhishu:low-balance:2026-12-24' })
    )
  })

  it('asks nobody to top up while the new user gift is still to be claimed', async () => {
    account.getBalance.mockResolvedValue(balance('$0.00', true))
    account.getSetupGift.mockResolvedValue({ status: 'available', amountDisplay: '$5.00', deadline: 0 })
    completed.fire({})
    await vi.advanceTimersByTimeAsync(10_000)
    expect(broadcast).toHaveBeenCalledExactlyOnceWith('zhishu.balance_changed', balance('$0.00', true))
    expect(publish).not.toHaveBeenCalled()
  })

  it('shows nothing it could not read, nor the balance of an account that has just left', async () => {
    account.getBalance.mockResolvedValueOnce(EMPTY_ZHISHU_BALANCE)
    completed.fire({})
    await vi.advanceTimersByTimeAsync(10_000)

    account.getBalance.mockImplementationOnce(async () => {
      bumpZhishuAccountEpoch()
      return balance('$9.00', true)
    })
    completed.fire({})
    await vi.advanceTimersByTimeAsync(10_000)

    expect(account.getBalance).toHaveBeenCalledTimes(2)
    expect(broadcast).not.toHaveBeenCalled()
    expect(publish).not.toHaveBeenCalled()
  })
})
