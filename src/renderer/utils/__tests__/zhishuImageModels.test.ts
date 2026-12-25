import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'

import { listZhishuImageModels, zhishuImageModelName, zhishuImageModelPayment } from '../zhishuImageModels'

const WORDS: Record<string, string> = {
  'zhishu.paintings.model_high_quality': 'high quality',
  'zhishu.paintings.model_fast': 'fast',
  'zhishu.paintings.model_preview': 'preview'
}
const t = ((key: string, options: { model: string }) => `${options.model} ${WORDS[key]}`) as unknown as TFunction

describe('zhishuImageModelName', () => {
  it.each([
    ['gpt-image-2', 'GPT Image 2'],
    ['gpt-image-2.5-flare', 'GPT 2.5 fast'],
    ['gpt-image-2.5-sunburst', 'GPT 2.5 high quality'],
    ['gpt-image-2.6', 'GPT Image 2.6'],
    ['gpt-image-2.6-flare', 'GPT 2.6'],
    ['gemini-3-pro-image', 'Nano Banana Pro'],
    ['gemini-3.1-flash-image-preview', 'Nano Banana 2 preview'],
    ['gemini-nano-banana-3', 'Nano Banana 3']
  ])('calls %s 「%s」, as the site does', (model, name) => {
    expect(zhishuImageModelName(model, t)).toBe(name)
  })

  it('tells a dated copy from its model by the date', () => {
    expect(zhishuImageModelName('gpt-image-2.5-sunburst-2026-09-08', t)).toBe('GPT 2.5 high quality 2026-09-08')
  })

  it('keeps the id of a model nobody named yet', () => {
    expect(zhishuImageModelName('gemini-4-image-preview', t)).toBe('gemini-4-image-preview')
  })
})

describe('listZhishuImageModels', () => {
  const site = [
    'gemini-nano-banana-3',
    'gpt-image-2.5-flare-2026-09-08',
    'gemini-3-pro-image',
    'gpt-image-2.5-flare',
    'gpt-image-2',
    'gpt-image-2.6-sunburst'
  ]

  it('puts the default first, then the common models newest first, then the less used', () => {
    expect(listZhishuImageModels(site, 'gpt-image-2')).toEqual([
      'gpt-image-2',
      'gpt-image-2.6-sunburst',
      'gpt-image-2.5-flare',
      'gemini-nano-banana-3',
      'gemini-3-pro-image'
    ])
  })

  it('keeps the model in use, whether it is a dated copy or gone from the site', () => {
    expect(listZhishuImageModels(site, 'gpt-image-2', 'gpt-image-2.5-flare-2026-09-08')).toContain(
      'gpt-image-2.5-flare-2026-09-08'
    )
    expect(listZhishuImageModels(site, 'gpt-image-2', 'gpt-image-1').at(-1)).toBe('gpt-image-1')
  })

  it('keeps a dated model whose plain name the site does not list', () => {
    expect(listZhishuImageModels(['gpt-image-3-2027-01-10'], '')).toEqual(['gpt-image-3-2027-01-10'])
  })
})

describe('zhishuImageModelPayment', () => {
  const balance = { imageCredits: 5, imageCreditsEnabled: true, imageCreditModels: ['gpt-image-2'] }

  it('says which models use the vouchers the account holds', () => {
    expect(zhishuImageModelPayment(balance, 'gpt-image-2')).toBe('vouchers')
    expect(zhishuImageModelPayment(balance, 'gemini-3-pro-image')).toBe('balance')
  })

  it('says nothing without vouchers or without the list of models they cover', () => {
    expect(zhishuImageModelPayment(undefined, 'gpt-image-2')).toBeUndefined()
    expect(zhishuImageModelPayment({ ...balance, imageCredits: 0 }, 'gpt-image-2')).toBeUndefined()
    expect(zhishuImageModelPayment({ ...balance, imageCreditsEnabled: false }, 'gpt-image-2')).toBeUndefined()
    expect(zhishuImageModelPayment({ ...balance, imageCreditModels: null }, 'gpt-image-2')).toBeUndefined()
  })
})
