import { setupTestDatabase } from '@test-helpers/db'
import { and, eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { preferenceTable } from '@data/db/schemas/preference'
import { ZhishuExportMenuSeeder } from '@data/db/seeding/seeders/zhishuExportMenuSeeder'
import { SeedRunner } from '@data/db/seeding/SeedRunner'

describe('Zhishu export menus: note apps that are not set up start switched off', () => {
  const dbh = setupTestDatabase()
  const store = (values: Record<string, unknown>) =>
    dbh.db
      .insert(preferenceTable)
      .values(Object.entries(values).map(([key, value]) => ({ scope: 'default', key, value })))
      .run()
  const read = (key: string) =>
    dbh.db
      .select()
      .from(preferenceTable)
      .where(and(eq(preferenceTable.scope, 'default'), eq(preferenceTable.key, key)))
      .get()?.value
  const seed = () => new SeedRunner(dbh.db).runAll([new ZhishuExportMenuSeeder()])

  beforeEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', true))
  afterEach(() => vi.unstubAllGlobals())

  it('switches off what is not set up and keeps what is, along with the file exports', () => {
    store({
      'data.export.menus.notion': true,
      'data.export.menus.yuque': true,
      'data.export.menus.docx': true,
      'data.integration.notion.api_key': 'secret',
      'data.integration.yuque.token': ''
    })
    seed()
    expect(read('data.export.menus.notion')).toBe(true)
    expect(read('data.export.menus.yuque')).toBe(false)
    expect(read('data.export.menus.docx')).toBe(true)
  })

  it('does not switch an entry off again after the user switched it on', () => {
    store({ 'data.export.menus.yuque': true })
    seed()
    dbh.db.update(preferenceTable).set({ value: true }).where(eq(preferenceTable.key, 'data.export.menus.yuque')).run()
    seed()
    expect(read('data.export.menus.yuque')).toBe(true)
  })

  it('leaves the upstream build alone', () => {
    vi.unstubAllGlobals()
    store({ 'data.export.menus.yuque': true })
    seed()
    expect(read('data.export.menus.yuque')).toBe(true)
  })
})
