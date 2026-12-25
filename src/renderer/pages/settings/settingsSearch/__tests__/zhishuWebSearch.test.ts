import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import zhCN from '@renderer/i18n/locales/zh-cn.json'

describe('web search in the settings search of the Zhishu build', () => {
  afterEach(() => vi.unstubAllGlobals())

  const search = async (query: string) => {
    vi.resetModules()
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    const { settingsSearchSections } = await import('../aggregate')
    const { rankEntries } = await import('../searchEngine')
    const texts: Record<string, string> = zhCN
    return rankEntries(query, settingsSearchSections, (key) => texts[key] ?? key).filter(
      ({ route }) => route === '/settings/websearch'
    )
  }

  it('finds the page by its name', async () => {
    expect(await search('联网搜索')).not.toEqual([])
  })

  it.each(['网络搜索', '网页搜索'])('still finds it by the old name "%s", at a heading the page has', async (query) => {
    const [hit] = await search(query)

    const page = readFileSync(resolve('src/renderer/pages/settings/WebSearchSettings/WebSearchSettings.tsx'), 'utf8')
    expect(hit.focusId).toBeDefined()
    expect(page).toContain(`id="${hit.focusId}"`)
  })
})
