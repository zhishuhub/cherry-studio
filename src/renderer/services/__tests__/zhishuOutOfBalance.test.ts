import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { IpcError } from '@shared/ipc/errors/IpcError'
import { zhishuErrorCodes } from '@shared/ipc/errors/zhishu'
import type { ZhishuSetupGift } from '@shared/ipc/schemas/zhishu'

import { rememberZhishuTeamMember } from '../zhishuAppPage'
import {
  claimZhishuSetupGift,
  rememberZhishuSetupGift,
  zhishuOutOfBalance,
  zhishuTopUpAction
} from '../zhishuOutOfBalance'

const mocks = vi.hoisted(() => ({ request: vi.fn() }))

vi.mock('@renderer/ipc', () => ({ ipcApi: { request: mocks.request } }))
vi.mock('@renderer/i18n/resolver', () => ({
  default: { t: (key: string, values?: { amount?: string }) => [key, values?.amount].filter(Boolean).join(' ') }
}))

const gift = (status: ZhishuSetupGift['status']): ZhishuSetupGift => ({ status, amountDisplay: '$5.00', deadline: 0 })
const feedback = { success: vi.fn(), error: vi.fn() }

describe('an account out of balance', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.request.mockReset()
  })
  afterEach(() => {
    rememberZhishuTeamMember(null)
    rememberZhishuSetupGift(null)
  })

  it('is offered the gift only while it can be claimed', () => {
    expect(zhishuOutOfBalance(gift('available'))).toMatchObject({ claimsGift: true, amount: '$5.00' })
    for (const other of [undefined, gift('pending'), gift('claimed'), gift('expired'), gift('unavailable')]) {
      expect(zhishuOutOfBalance(other)).toEqual({
        textKey: 'error.diagnosis.quota',
        labelKey: 'zhishu.account.recharge'
      })
    }
  })

  it('has no button for a team member, whose admin tops up', () => {
    rememberZhishuTeamMember(true)
    rememberZhishuSetupGift(gift('available'))
    expect(zhishuOutOfBalance(gift('available'))).toEqual({ textKey: 'zhishu.error.quota_team' })
    expect(zhishuTopUpAction(feedback)).toBeUndefined()
  })

  it('claims the gift from a toast and says it arrived', async () => {
    rememberZhishuSetupGift(gift('available'))
    mocks.request.mockResolvedValue(gift('claimed'))
    const action = zhishuTopUpAction(feedback)
    expect(action?.label).toBe('zhishu.gift.chip $5.00')

    await action?.onClick()
    expect(mocks.request).toHaveBeenCalledExactlyOnceWith('zhishu.claim_setup_gift')
    expect(feedback.success).toHaveBeenCalledExactlyOnceWith('zhishu.gift.claimed $5.00')
  })

  it('keeps quiet about a gift the page itself shows as received, but never about a refusal', async () => {
    mocks.request.mockResolvedValueOnce(gift('claimed'))
    await claimZhishuSetupGift(feedback, { announce: false })
    expect(feedback.success).not.toHaveBeenCalled()

    mocks.request.mockRejectedValueOnce(new IpcError(zhishuErrorCodes.REJECTED, '请用浏览器登录网站领取'))
    await claimZhishuSetupGift(feedback, { announce: false })
    expect(feedback.error).toHaveBeenLastCalledWith('请用浏览器登录网站领取')

    // Anything else is not worded for the user.
    mocks.request.mockRejectedValueOnce(new IpcError(zhishuErrorCodes.NETWORK, 'Could not reach the site'))
    await claimZhishuSetupGift(feedback)
    expect(feedback.error).toHaveBeenLastCalledWith('zhishu.error.network')
  })
})
