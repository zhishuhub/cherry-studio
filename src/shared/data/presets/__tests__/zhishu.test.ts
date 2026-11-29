import { afterEach, describe, expect, it, vi } from 'vitest'

import { isZhishuManaged, normalizeZhishuSite } from '@shared/data/presets/zhishu'

describe('normalizeZhishuSite', () => {
  it('turns what users type for their site into its https origin', () => {
    expect(normalizeZhishuSite('zhishuhub.com')).toBe('https://zhishuhub.com')
    expect(normalizeZhishuSite('  https://sub.example.com/console/keys  ')).toBe('https://sub.example.com')
    expect(normalizeZhishuSite('http://192.168.1.10:3000/')).toBe('http://192.168.1.10:3000')
  })

  it('rejects input that is not a website address', () => {
    expect(normalizeZhishuSite('')).toBeNull()
    expect(normalizeZhishuSite('ftp://example.com')).toBeNull()
    expect(normalizeZhishuSite('https://user:pass@example.com')).toBeNull()
    expect(normalizeZhishuSite('not a site')).toBeNull()
  })
})

describe('isZhishuManaged', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps the upstream behavior when the build does not define the switch', () => {
    expect(isZhishuManaged()).toBe(false)
  })

  it('turns on in Zhishu builds', () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    expect(isZhishuManaged()).toBe(true)
  })
})
