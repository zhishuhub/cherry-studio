import { describe, expect, it } from 'vitest'

import { parseZhishuBalance, parseZhishuTopUpInfo, zhishuImageCreditHint } from '@shared/data/presets/zhishuTopUp'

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

describe('parseZhishuTopUpInfo', () => {
  it('reads the voucher models the site lists, skipping junk entries', () => {
    expect(parseZhishuTopUpInfo({ image_credit_models: ['gpt-image-2', 42, ''] }).imageCreditModels).toEqual([
      'gpt-image-2'
    ])
    expect(parseZhishuTopUpInfo(null).imageCreditModels).toEqual([])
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
    expect(zhishuImageCreditHint(balance, models, 'gemini-3-pro-image', 1)).toEqual({
      kind: 'not_used',
      count: 1,
      left: 200
    })
    expect(zhishuImageCreditHint({ ...balance, imageCredits: 0 }, models, 'gemini-3-pro-image', 1)).toBeNull()
    expect(zhishuImageCreditHint(balance, [], 'gemini-3-pro-image', 1)).toBeNull()
  })

  it('stays quiet when vouchers are off, or when the site does not report them', () => {
    expect(zhishuImageCreditHint({ ...balance, imageCreditsEnabled: false }, models, 'gpt-image-2', 1)).toBeNull()
    expect(
      zhishuImageCreditHint({ imageCredits: null, imageCreditsEnabled: true }, models, 'gpt-image-2', 1)
    ).toBeNull()
    expect(zhishuImageCreditHint(undefined, models, 'gpt-image-2', 1)).toBeNull()
  })
})
