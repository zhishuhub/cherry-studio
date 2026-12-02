import { setupTestDatabase } from '@test-helpers/db'
import { and, eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { preferenceTable } from '@data/db/schemas/preference'
import { SeedRunner } from '@data/db/seeding/SeedRunner'
import { ZhishuSidebarShortcutSeeder } from '@data/db/seeding/seeders/zhishuSidebarShortcutSeeder'
import { createSidebarShortcutId, type SidebarShortcutTarget } from '@shared/data/preference/preferenceTypes'

describe('Zhishu sidebar: knowledge base slot becomes the skill square', () => {
  const dbh = setupTestDatabase()
  const scope = and(eq(preferenceTable.scope, 'default'), eq(preferenceTable.key, 'ui.sidebar_shortcut'))
  const shortcut = (id: string) => {
    const target: SidebarShortcutTarget = { kind: 'resource', locator: { providerId: 'core.app', resourceId: id } }
    return { type: 'shortcut', id: createSidebarShortcutId(target), target }
  }
  const store = (ids: string[]) =>
    dbh.db
      .insert(preferenceTable)
      .values({ scope: 'default', key: 'ui.sidebar_shortcut', value: ids.map(shortcut) })
      .run()
  const read = () => dbh.db.select().from(preferenceTable).where(scope).get()?.value
  const seed = () => new SeedRunner(dbh.db).runAll([new ZhishuSidebarShortcutSeeder()])

  beforeEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', true))
  afterEach(() => vi.unstubAllGlobals())

  it('puts the skill square where the knowledge base was, keeping the user order', () => {
    store(['paintings', 'knowledge', 'agents'])
    seed()
    expect(read()).toEqual(['paintings', 'marketplace', 'agents'].map(shortcut))
  })

  it('drops the knowledge base without duplicating an already pinned skill square', () => {
    store(['marketplace', 'knowledge', 'agents'])
    seed()
    expect(read()).toEqual(['marketplace', 'agents'].map(shortcut))
  })

  it('leaves the upstream build alone', () => {
    vi.unstubAllGlobals()
    store(['knowledge'])
    seed()
    expect(read()).toEqual([shortcut('knowledge')])
  })
})
