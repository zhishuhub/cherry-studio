import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { zhishuSavedParams } from '../zhishuPainting'
import { fillZhishuPromptBlanks, isOwnPaintingPrompt } from '../zhishuPaintingIdeas'

describe('Zhishu painting helpers', () => {
  beforeEach(() => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
  })

  afterEach(() => {
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
  })

  it('sends the example in a field nobody filled in, not the field markers', () => {
    expect(fillZhishuPromptBlanks('标题「${周末去哪儿玩}」，时间${ 周六 }')).toBe('标题「周末去哪儿玩」，时间周六')
    expect(fillZhishuPromptBlanks('价格 $5，{不是空位}')).toBe('价格 $5，{不是空位}')
  })

  it('leaves the prompt alone in the upstream build', () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
    expect(fillZhishuPromptBlanks('Poster for ${CITY}')).toBe('Poster for ${CITY}')
  })

  it('asks before replacing only what the user wrote', () => {
    const presets = ['template', 'idea ${example}']
    expect(isOwnPaintingPrompt('  ', presets)).toBe(false)
    expect(isOwnPaintingPrompt('idea ${example}', presets)).toBe(false)
    expect(isOwnPaintingPrompt('idea mine', presets)).toBe(true)
  })

  it.each([
    ['1024x1536', { params: { size: '1024x1536' } }],
    ['ASPECT_3_4', { params: { aspectRatio: 'ASPECT_3_4' } }],
    ['3:4', { params: { aspectRatio: '3:4' } }],
    ['2K', { params: { imageResolution: '2K' } }],
    ['auto', undefined],
    [undefined, undefined]
  ])('puts the size a saved painting asked for back into its options (%s)', (requestedSize, expected) => {
    expect(zhishuSavedParams('zhishu', requestedSize)).toEqual(expected)
    expect(zhishuSavedParams('openai', requestedSize)).toBeUndefined()
  })
})
