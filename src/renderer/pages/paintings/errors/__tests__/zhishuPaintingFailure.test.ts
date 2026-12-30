import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@renderer/i18n/resolver'
import { toast } from '@renderer/services/toast'
import { rememberZhishuSetupGift } from '@renderer/services/zhishuOutOfBalance'

import {
  describeZhishuPaintingFailure,
  presentZhishuPaintingFailure,
  setZhishuPaintingOnScreen
} from '../zhishuPaintingFailure'

describe('a failed painting in the Zhishu build', () => {
  beforeEach(() => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
  })

  afterEach(() => {
    setZhishuPaintingOnScreen(null)
    rememberZhishuSetupGift(null)
    vi.restoreAllMocks()
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
  })

  it.each([
    ['用户额度不足, 剩余额度: ＄0.00', 'zhishu.paintings.failed_quota', 'recharge'],
    ['Request rejected: content_policy_violation', 'zhishu.paintings.failed_content', 'again'],
    ['Payload too large', 'zhishu.paintings.failed_payload', 'again'],
    ['Input image exceeds pixel limit', 'zhishu.paintings.failed_payload', 'again'],
    ['Too many requests', 'zhishu.paintings.failed_busy', 'again'],
    ['GENERATE_FAILED', 'zhishu.paintings.failed_empty', 'again'],
    ['Could not reach the site', 'zhishu.paintings.failed_network', 'again'],
    ['something nobody has seen', 'zhishu.paintings.failed_unknown', 'again']
  ])('reads 「%s」 as %s', (message, reasonKey, action) => {
    expect(describeZhishuPaintingFailure(message, false)).toMatchObject({ reasonKey, action })
  })

  it.each([
    '这次没画出图，可能已经扣费，没有自动重画',
    'The image provider returned a successful response but no usable image data. The operation may still have been billed.',
    'Cannot connect to API: net::ERR_INTERNET_DISCONNECTED',
    'read ECONNRESET',
    'The operation timed out',
    'HTTP 504 <html>'
  ])('has the user check the usage records before drawing again after 「%s」', (message) => {
    expect(describeZhishuPaintingFailure(message, false)).toMatchObject({
      reasonKey: 'zhishu.paintings.failed_maybe_charged',
      action: 'again'
    })
  })

  it('reads the line a gateway timeout is stored as the same way', () => {
    expect(describeZhishuPaintingFailure(i18n.t('error.http.504'), false)).toMatchObject({
      reasonKey: 'zhishu.paintings.failed_maybe_charged',
      action: 'again'
    })
  })

  it('does not send a team member to top up a balance only the admin can', () => {
    expect(describeZhishuPaintingFailure('用户额度不足', true)).toMatchObject({
      reasonKey: 'zhishu.paintings.failed_quota_team',
      action: null
    })
  })

  it('offers another try after a refused key while still signed in, and only then', () => {
    expect(describeZhishuPaintingFailure('REQ_ERROR_TOKEN', false, true)).toMatchObject({ action: 'again' })
    expect(describeZhishuPaintingFailure('REQ_ERROR_TOKEN', false, false)).toMatchObject({
      reasonKey: 'zhishu.error.signed_out',
      action: null
    })
  })

  it('keeps the original reply for the details, but not an internal code', () => {
    expect(describeZhishuPaintingFailure('something nobody has seen', false).detail).toBe('something nobody has seen')
    expect(describeZhishuPaintingFailure('GENERATE_FAILED', false).detail).toBeUndefined()
    expect(describeZhishuPaintingFailure(null, false)).toMatchObject({
      reasonKey: 'zhishu.paintings.failed_unknown',
      detail: undefined
    })
  })

  it('announces only a painting that failed out of sight', () => {
    const announce = vi.spyOn(toast, 'error').mockImplementation(() => 'key')
    setZhishuPaintingOnScreen('on-screen')

    expect(presentZhishuPaintingFailure('on-screen', new Error('busy'))).toBe(true)
    expect(announce).not.toHaveBeenCalled()

    expect(presentZhishuPaintingFailure('elsewhere', new Error('busy'))).toBe(true)
    expect(announce).toHaveBeenCalledOnce()
  })

  it('does not ask for money above a button that claims the new user gift', () => {
    const announce = vi.spyOn(toast, 'error').mockImplementation(() => 'key')
    rememberZhishuSetupGift({ status: 'available', amountDisplay: '$5.00', deadline: 0 })
    presentZhishuPaintingFailure('elsewhere', new Error('用户额度不足, 剩余额度: ＄0.00'))
    expect(announce).toHaveBeenCalledWith(
      expect.objectContaining({ description: i18n.t('zhishu.error.quota_gift', { amount: '$5.00' }) })
    )
  })

  it('leaves the upstream build to its own dialog', () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
    expect(presentZhishuPaintingFailure('elsewhere', new Error('busy'))).toBe(false)
  })
})
