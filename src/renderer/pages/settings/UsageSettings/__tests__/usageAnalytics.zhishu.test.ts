import { afterEach, describe, expect, it, vi } from 'vitest'

import { GROUP_BY_KEYS, isGroupByOffered } from '../usageAnalytics'

describe('isGroupByOffered', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('leaves out provider and key in the Zhishu build, where one account makes every request', () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    expect(GROUP_BY_KEYS.filter(isGroupByOffered)).toEqual(['model', 'source'])
  })

  it('offers every grouping in the upstream build', () => {
    expect(GROUP_BY_KEYS.filter(isGroupByOffered)).toEqual([...GROUP_BY_KEYS])
  })
})
