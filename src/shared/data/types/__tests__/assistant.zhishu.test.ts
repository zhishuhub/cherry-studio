import { afterEach, describe, expect, it, vi } from 'vitest'

describe('default assistant settings', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    ['Zhishu', true],
    ['upstream', false]
  ])('lets a new assistant draw only in the Zhishu build (%s)', async (_name, managed) => {
    vi.resetModules()
    vi.stubGlobal('__ZHISHU_MANAGED__', managed)

    const { DEFAULT_ASSISTANT_SETTINGS } = await import('../assistant')

    expect(DEFAULT_ASSISTANT_SETTINGS.enableGenerateImage).toBe(managed)
  })
})
