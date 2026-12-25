import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ImageGenerationSupport } from '@shared/data/types/model'

import { withZhishuImageEdit } from '../zhishuImageSupport'

const generateOnly: ImageGenerationSupport = {
  modes: { generate: { supports: { size: { type: 'enum', options: ['1024x1024'] } } } }
}

describe('withZhishuImageEdit', () => {
  beforeEach(() => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('lets the site models listed as generate-only edit with the same options', () => {
    expect(withZhishuImageEdit('zhishu', generateOnly)).toEqual({
      modes: { generate: generateOnly.modes.generate, edit: generateOnly.modes.generate }
    })
  })

  it('lets a site model the catalog does not know draw and edit', () => {
    expect(withZhishuImageEdit('zhishu', null)).toEqual({
      modes: { generate: { supports: {} }, edit: { supports: {} } }
    })
  })

  it('keeps the edit options a model declares itself', () => {
    const support: ImageGenerationSupport = {
      modes: { generate: { supports: {} }, edit: { supports: {}, maxInputImages: 4 } }
    }
    expect(withZhishuImageEdit('zhishu', support)).toBe(support)
  })

  it('leaves other providers and the upstream build alone', () => {
    expect(withZhishuImageEdit('openai', generateOnly)).toBe(generateOnly)
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
    expect(withZhishuImageEdit('zhishu', generateOnly)).toBe(generateOnly)
    expect(withZhishuImageEdit('zhishu', null)).toBeNull()
  })
})
