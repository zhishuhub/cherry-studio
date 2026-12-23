import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => vi.unstubAllGlobals())

describe('settings menu edition', () => {
  it.each(['global', 'cn'])('shows personal information in the %s edition', async (edition) => {
    vi.resetModules()
    vi.stubGlobal('__APP_EDITION__', edition)

    const { settingsMenu } = await import('@renderer/components/settingsMenu')

    expect(settingsMenu.some(({ route }) => route === '/settings/profile')).toBe(true)
    expect(settingsMenu.some(({ route }) => route === '/settings/scheduled-tasks')).toBe(false)
    expect(settingsMenu.some(({ route }) => route === '/settings/api-gateway')).toBe(false)
    expect(settingsMenu.some(({ route }) => route === '/settings/usage')).toBe(true)
  })

  it('keeps the Zhishu menu short: everything else is hidden or under Advanced', async () => {
    vi.resetModules()
    vi.stubGlobal('__ZHISHU_MANAGED__', true)

    const { ADVANCED_GROUP_KEY, settingsMenu } = await import('@renderer/components/settingsMenu')
    const { settingsSearchSections } = await import('../aggregate')
    const { extensionsSearchSections } = await import('../extensionsSearch')

    expect(settingsMenu.filter(({ groupKey }) => groupKey !== ADVANCED_GROUP_KEY).map(({ route }) => route)).toEqual([
      '/settings/provider',
      '/settings/local-agents',
      '/settings/model',
      '/app/marketplace/skills',
      '/settings/general',
      '/settings/appearance',
      '/settings/notifications',
      '/settings/data',
      '/settings/archive',
      '/settings/device-connections',
      '/settings/selection-assistant',
      '/settings/about'
    ])
    expect(settingsMenu.some(({ route }) => route === '/settings/profile')).toBe(false)
    expect(settingsMenu.some(({ route }) => route === '/app/marketplace/mcp')).toBe(true)
    // Upstream's Extensions Center pages (plugins, sources) are not reachable from search either.
    expect(extensionsSearchSections.map(({ route, entries }) => [route, entries.length])).toEqual([
      ['/app/marketplace', 0]
    ])
    const notifications = settingsSearchSections.find(({ route }) => route === '/settings/notifications')
    expect(notifications?.entries.map(({ anchorId }) => anchorId)).not.toContain('knowledge-embed-notification')
    expect(notifications?.entries.map(({ anchorId }) => anchorId)).toContain('backup-notification')
  })
})
