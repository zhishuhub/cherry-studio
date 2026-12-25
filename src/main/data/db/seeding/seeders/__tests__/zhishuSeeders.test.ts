import { readFileSync } from 'node:fs'
import path from 'node:path'

import { setupTestDatabase } from '@test-helpers/db'
import { and, eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { appStateTable } from '@data/db/schemas/appState'
import { assistantTable } from '@data/db/schemas/assistant'
import { preferenceTable } from '@data/db/schemas/preference'
import { PreferenceSeeder } from '@data/db/seeding/seeders/preferenceSeeder'
import { zhishuSeeders } from '@data/db/seeding/seeders/zhishuSeeders'
import { SeedRunner } from '@data/db/seeding/SeedRunner'
import type { DbType } from '@data/db/types'
import { DefaultPreferences } from '@shared/data/preference/preferenceSchemas'
import type { PreferenceKeyType, SelectionActionItem } from '@shared/data/preference/preferenceTypes'
import { DEFAULT_ASSISTANT_SETTINGS } from '@shared/data/types/assistant'

const platform = vi.hoisted(() => ({ isWin: true }))
vi.mock('@main/core/platform', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  get isWin() {
    return platform.isWin
  }
}))

const ACTIONS = 'feature.selection.action_items'

describe('Zhishu defaults', () => {
  const dbh = setupTestDatabase()
  const scope = (key: PreferenceKeyType) => and(eq(preferenceTable.scope, 'default'), eq(preferenceTable.key, key))
  const read = (key: PreferenceKeyType) => dbh.db.select().from(preferenceTable).where(scope(key)).get()?.value
  const store = (values: Partial<Record<PreferenceKeyType, unknown>>) => {
    for (const [key, value] of Object.entries(values)) {
      dbh.db.update(preferenceTable).set({ value }).where(scope(key as PreferenceKeyType)).run()
    }
  }
  const enabledActions = () =>
    (read(ACTIONS) as SelectionActionItem[]).filter((item) => item.enabled).map(({ id }) => id)
  const seed = () => new SeedRunner(dbh.db).runAll([new PreferenceSeeder(), ...zhishuSeeders])
  /** An install that ran before these seeders existed: the preferences are there and the bootstrap window is closed. */
  const existingInstall = (values: Partial<Record<PreferenceKeyType, unknown>> = {}) => {
    new SeedRunner(dbh.db).runAll([new PreferenceSeeder()])
    store(values)
  }

  beforeEach(() => {
    platform.isWin = true
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('sets up a new Windows install with lists by time, an upload button and screenshots without a global key', () => {
    seed()
    expect(read('agent.session.display_mode')).toBe('time')
    expect(read('topic.tab.display_mode')).toBe('time')
    expect(read('chat.input.toolbar.pinned_tools')).toEqual([
      'composer:new-conversation',
      'attachment',
      'composer:screenshot',
      'web-search'
    ])
    expect(read('agent.input.toolbar.pinned_tools')).toEqual([
      'composer:new-session',
      'attachment',
      'skills',
      'permission-mode'
    ])
    expect(read('feature.screenshot.enabled')).toBe(true)
    expect(read('shortcut.screenshot.capture')).toMatchObject({ enabled: false })
    expect(enabledActions()).toEqual([
      'translate',
      'explain',
      'summary',
      'search',
      'ask-agent',
      'refine',
      'zhishu-reply'
    ])
  })

  // The ids are the composer's own; one renamed by an upstream merge would just make its button disappear.
  it.each([
    ['chat.input.toolbar.pinned_tools', 'ChatComposer.tsx'],
    ['agent.input.toolbar.pinned_tools', 'AgentComposer.tsx']
  ] as const)('pins only buttons the composer has (%s)', (key, composer) => {
    seed()
    const source = [`variants/${composer}`, 'tools/toolbarManifests.tsx']
      .map((file) => readFileSync(path.resolve('src/renderer/components/composer', file), 'utf8'))
      .join('\n')
    const pinned = read(key) as string[]
    expect(pinned.filter((id) => !source.includes(`'${id}'`))).toEqual([])
  })

  it('leaves screenshots off on other systems, where the user first has to allow screen recording', () => {
    platform.isWin = false
    seed()
    expect(read('feature.screenshot.enabled')).toBe(false)
    expect(read('chat.input.toolbar.pinned_tools')).toEqual(['composer:new-conversation', 'attachment', 'web-search'])
  })

  it('gives an existing install the safer defaults once, and keeps its lists and buttons as they are', () => {
    existingInstall()
    seed()
    expect(read('data.trash.retention_days')).toBe(0)
    expect(read('app.power.prevent_sleep_when_busy')).toBe(true)
    expect(read('app.notification.assistant.enabled')).toBe(true)
    expect(read('app.notification.usage.os.enabled')).toBe(true)
    expect(read('image.retry.max_attempts')).toBe(0)
    for (const key of [
      'agent.session.display_mode',
      'topic.tab.display_mode',
      'agent.input.toolbar.pinned_tools',
      'chat.input.toolbar.pinned_tools',
      'feature.screenshot.enabled',
      'shortcut.screenshot.capture'
    ] as const) {
      expect(read(key)).toEqual(DefaultPreferences.default[key])
    }
    const actions = read(ACTIONS) as SelectionActionItem[]
    expect(actions.slice(0, -1)).toEqual(DefaultPreferences.default[ACTIONS])
    expect(actions.at(-1)).toMatchObject({ id: 'zhishu-reply', isBuiltIn: false, runner: 'default', enabled: true })

    store({
      'data.trash.retention_days': 30,
      'app.notification.assistant.enabled': false,
      'image.retry.max_attempts': 2,
      [ACTIONS]: []
    })
    seed()
    expect(read('data.trash.retention_days')).toBe(30)
    expect(read('app.notification.assistant.enabled')).toBe(false)
    expect(read('image.retry.max_attempts')).toBe(2)
    expect(read(ACTIONS)).toEqual([])
  })

  it('keeps an archive period and a number of image retries the user picked', () => {
    existingInstall({ 'data.trash.retention_days': 90, 'image.retry.max_attempts': 1 })
    seed()
    expect(read('data.trash.retention_days')).toBe(90)
    expect(read('image.retry.max_attempts')).toBe(1)
  })

  it('adds no reply action to a selection toolbar that is already full', () => {
    const full = DefaultPreferences.default[ACTIONS].map((item) => ({ ...item, enabled: true }))
    existingInstall({ [ACTIONS]: full })
    seed()
    expect(read(ACTIONS)).toEqual(full)
  })

  it('lets only the assistant the app created draw, whatever the user named it', () => {
    existingInstall()
    dbh.db
      .insert(appStateTable)
      .values([
        { key: 'seed:cherryaiDefaultModel', value: { version: '1' }, createdAt: 10 },
        { key: 'seed:defaultAssistant', value: { version: '1' }, createdAt: 12 }
      ])
      .run()
    const settings = { ...DEFAULT_ASSISTANT_SETTINGS, enableGenerateImage: false }
    dbh.db
      .insert(assistantTable)
      .values([
        { name: 'Renamed', emoji: '🌟', settings, createdAt: 11, orderKey: 'a0' },
        { name: 'Mine', emoji: '🌟', settings, createdAt: 20, orderKey: 'a1' }
      ])
      .run()
    seed()
    const canDraw = dbh.db
      .select()
      .from(assistantTable)
      .all()
      .map((row) => [row.name, row.settings.enableGenerateImage])
    expect(canDraw).toEqual(
      expect.arrayContaining([
        ['Renamed', true],
        ['Mine', false]
      ])
    )
  })

  // An error thrown here would stop the start-up of the app.
  it.each(zhishuSeeders)('skips $name when it fails', (seeder) => {
    expect(() => seeder.run({} as DbType)).not.toThrow()
  })

  it('leaves the upstream build alone', () => {
    vi.unstubAllGlobals()
    seed()
    for (const key of [
      'data.trash.retention_days',
      'image.retry.max_attempts',
      'topic.tab.display_mode',
      ACTIONS
    ] as const) {
      expect(read(key)).toEqual(DefaultPreferences.default[key])
    }
  })
})
