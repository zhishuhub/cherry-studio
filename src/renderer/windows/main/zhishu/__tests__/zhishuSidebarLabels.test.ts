// @vitest-environment jsdom
import { MockCacheUtils } from '@test-mocks/renderer/CacheService'
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest'

import { cacheService } from '@data/CacheService'
import i18n from '@renderer/i18n/resolver'

import { showSidebarLabelsOnce } from '../zhishuSidebarLabels'

describe('showSidebarLabelsOnce', () => {
  const width = () => cacheService.getPersist('ui.sidebar.width')

  beforeEach(() => {
    localStorage.clear()
    MockCacheUtils.resetMocks()
  })

  it.each([
    ['zh-CN', 132],
    ['en-US', 160]
  ])('leaves room for the names in %s', async (language, expected) => {
    const original = i18n.language
    onTestFinished(async () => {
      await i18n.changeLanguage(original)
    })
    await i18n.changeLanguage(language)
    cacheService.setPersist('ui.sidebar.width', 48)
    showSidebarLabelsOnce()
    expect(width()).toBe(expected)
  })

  it('shows the names once and leaves a sidebar narrowed again afterwards alone', () => {
    cacheService.setPersist('ui.sidebar.width', 48)
    showSidebarLabelsOnce()
    expect(width()).toBeGreaterThan(120)
    cacheService.setPersist('ui.sidebar.width', 48)
    showSidebarLabelsOnce()
    expect(width()).toBe(48)
  })

  it.each([
    ['widened', 200],
    ['hidden', 0]
  ])('keeps a sidebar the user has %s', (_case, chosen) => {
    cacheService.setPersist('ui.sidebar.width', chosen)
    showSidebarLabelsOnce()
    expect(width()).toBe(chosen)
  })
})
