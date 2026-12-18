import { describe, expect, it } from 'vitest'

import {
  formatZhishuCredit,
  isZhishuPaymentClosed,
  parseZhishuBalance,
  parseZhishuTopUpInfo,
  parseZhishuTopUpOrder,
  parseZhishuTopUpOrderStatus,
  zhishuImageCreditHint,
  zhishuPayMethods,
  zhishuPaymentDeadline,
  zhishuPaymentMinutesLeft,
  zhishuPaymentPollDelay,
  zhishuRechargePackages
} from '@shared/data/presets/zhishuTopUp'

// The packages the site's wallet offered on 2026-12-15 (pay in yuan, credit in US dollars).
const SITE_PACKAGES = [
  { id: 'starter', pay_amount: 30, credit_amount: 100 },
  { id: 'value', pay_amount: 100, credit_amount: 450, badge: 'hot' },
  { id: 'pro', pay_amount: 258, credit_amount: 1200, recommended: true, image_credits: 200 },
  { id: 'ultra', pay_amount: 558, credit_amount: 2800, image_credits: 500 },
  { id: 'max', pay_amount: 998, credit_amount: 5200, image_credits: 1000 },
  { id: 'custom', pay_amount: 0, credit_amount: 0, custom: true }
]

describe('parseZhishuBalance', () => {
  it('reads the vouchers, voucher models and team membership the site reports', () => {
    expect(
      parseZhishuBalance({
        quota: 1,
        display: '$1,234.56',
        low: false,
        image_credits: 874,
        image_credits_enabled: true,
        image_credit_models: ['gpt-image-2', '', 7],
        team_member: true
      })
    ).toEqual({
      display: '$1,234.56',
      low: false,
      imageCredits: 874,
      imageCreditsEnabled: true,
      imageCreditModels: ['gpt-image-2'],
      teamMember: true
    })
    // Vouchers off: the site sends an empty list, which is not the same as not reporting one
    expect(parseZhishuBalance({ display: '$1.00', image_credit_models: [] }).imageCreditModels).toEqual([])
  })

  it('leaves vouchers unknown on an older site that does not report them', () => {
    expect(parseZhishuBalance({ display: '＄0.82', low: true })).toEqual({
      display: '＄0.82',
      low: true,
      imageCredits: null,
      imageCreditsEnabled: false,
      imageCreditModels: null,
      teamMember: false
    })
  })
})

describe('top-up packages', () => {
  const info = parseZhishuTopUpInfo({
    enable_wechat_pay_topup: true,
    enable_alipay_topup: false,
    wechat_pay_packages: SITE_PACKAGES,
    alipay_packages: SITE_PACKAGES,
    image_credit_models: ['gpt-image-2', 42, '']
  })

  it('offers the fixed packages from ¥100 up, cheapest first, without the custom amount', () => {
    expect(zhishuRechargePackages(info, 'wechat').map((entry) => entry.id)).toEqual(['value', 'pro', 'ultra', 'max'])
    expect(zhishuRechargePackages(info, 'wechat')[1]).toEqual({
      id: 'pro',
      payAmount: 258,
      creditAmount: 1200,
      imageCredits: 200,
      custom: false
    })
  })

  it('only lists payment methods the site has turned on', () => {
    expect(zhishuPayMethods(info)).toEqual(['wechat'])
    expect(info.imageCreditModels).toEqual(['gpt-image-2'])
    expect(zhishuPayMethods(parseZhishuTopUpInfo(null))).toEqual([])
  })
})

describe('formatZhishuCredit', () => {
  it('writes dollar credit the way the website does', () => {
    expect(formatZhishuCredit(450)).toBe('$450')
    expect(formatZhishuCredit(5200)).toBe('$5,200')
    expect(formatZhishuCredit(12.5)).toBe('$12.50')
  })
})

describe('orders', () => {
  it('reads a placed order and its package', () => {
    expect(
      parseZhishuTopUpOrder({
        qr_code: 'weixin://wxpay/bizpayurl?pr=abc',
        trade_no: 'T1',
        expires_in: 900,
        expires_at: 1_800_000_000,
        package: { id: 'pro', pay_amount: 258, credit_amount: 1200, image_credits: 200 }
      })
    ).toEqual({
      tradeNo: 'T1',
      qrCode: 'weixin://wxpay/bizpayurl?pr=abc',
      payUrl: '',
      expiresIn: 900,
      expiresAt: 1_800_000_000,
      payAmount: 258,
      creditAmount: 1200,
      imageCredits: 200
    })
    // Alipay: the cashier page is shown in a frame and can also be opened in the browser
    expect(
      parseZhishuTopUpOrder({
        qr_code: 'https://openapi.alipay.com/gateway.do?a=1',
        pay_url: 'https://openapi.alipay.com/gateway.do?a=1',
        trade_no: 'T2'
      })?.payUrl
    ).toBe('https://openapi.alipay.com/gateway.do?a=1')
    expect(parseZhishuTopUpOrder({ trade_no: 'T1' })).toBeNull()
  })

  it('treats a status the app does not know as still waiting', () => {
    expect(parseZhishuTopUpOrderStatus({ status: 'success', credit_amount: 1200 })).toEqual({
      status: 'success',
      creditAmount: 1200
    })
    expect(parseZhishuTopUpOrderStatus({ status: 'refunding' }).status).toBe('pending')
    expect(isZhishuPaymentClosed('expired')).toBe(true)
    expect(isZhishuPaymentClosed('pending')).toBe(false)
  })
})

describe('payment timing', () => {
  it('asks often at first and less while the code sits unpaid', () => {
    expect(zhishuPaymentPollDelay(30_000)).toBe(2_000)
    expect(zhishuPaymentPollDelay(5 * 60_000)).toBe(10_000)
    expect(zhishuPaymentPollDelay(20 * 60_000)).toBe(30_000)
  })

  it('counts the deadline from when the reply arrived, not from the site clock', () => {
    expect(zhishuPaymentDeadline({ expiresIn: 900, expiresAt: 1 }, 1_000)).toBe(901_000)
    expect(zhishuPaymentDeadline({ expiresIn: -1, expiresAt: 2_000 }, 1_000)).toBe(2_000_000)
    expect(zhishuPaymentDeadline({ expiresIn: -1, expiresAt: 0 }, 1_000)).toBe(0)
  })

  it('says how many minutes are left only near the end', () => {
    expect(zhishuPaymentMinutesLeft(10 * 60_000, 0)).toBeNull()
    expect(zhishuPaymentMinutesLeft(150_000, 0)).toBe(3)
    expect(zhishuPaymentMinutesLeft(30_000, 0)).toBe(1)
    expect(zhishuPaymentMinutesLeft(30_000, 40_000)).toBeNull()
    expect(zhishuPaymentMinutesLeft(0, 0)).toBeNull()
  })
})

describe('zhishuImageCreditHint', () => {
  const balance = { imageCredits: 200, imageCreditsEnabled: true }
  const models = ['gpt-image-2', 'gpt-image-2.5-flare']

  it('counts the vouchers a run will use on a voucher model', () => {
    expect(zhishuImageCreditHint(balance, models, 'gpt-image-2', 1)).toEqual({ kind: 'covered', count: 1, left: 200 })
    expect(zhishuImageCreditHint(balance, models, 'gpt-image-2', 4)).toEqual({ kind: 'covered', count: 4, left: 200 })
  })

  it('says when vouchers run out or do not cover the whole run', () => {
    expect(zhishuImageCreditHint({ ...balance, imageCredits: 0 }, models, 'gpt-image-2', 1)?.kind).toBe('empty')
    expect(zhishuImageCreditHint({ ...balance, imageCredits: 2 }, models, 'gpt-image-2', 4)).toEqual({
      kind: 'partial',
      count: 4,
      left: 2
    })
  })

  it('says a model outside the voucher list (banana) is paid from the balance while vouchers are held', () => {
    expect(zhishuImageCreditHint(balance, models, 'gemini-3-pro-image', 1)).toEqual({ kind: 'not_used', count: 1, left: 200 })
    expect(zhishuImageCreditHint({ ...balance, imageCredits: 0 }, models, 'gemini-3-pro-image', 1)).toBeNull()
    expect(zhishuImageCreditHint(balance, [], 'gemini-3-pro-image', 1)).toBeNull()
  })

  it('stays quiet when vouchers are off, or when the site does not report them', () => {
    expect(zhishuImageCreditHint({ ...balance, imageCreditsEnabled: false }, models, 'gpt-image-2', 1)).toBeNull()
    expect(zhishuImageCreditHint({ imageCredits: null, imageCreditsEnabled: true }, models, 'gpt-image-2', 1)).toBeNull()
    expect(zhishuImageCreditHint(undefined, models, 'gpt-image-2', 1)).toBeNull()
  })
})
