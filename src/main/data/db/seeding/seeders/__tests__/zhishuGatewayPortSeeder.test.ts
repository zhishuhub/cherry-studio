import { setupTestDatabase } from '@test-helpers/db'
import { eq } from 'drizzle-orm'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { preferenceTable } from '@data/db/schemas/preference'
import { ZHISHU_GATEWAY_PORT, ZhishuGatewayPortSeeder } from '@data/db/seeding/seeders/zhishuGatewayPortSeeder'
import { DefaultPreferences } from '@shared/data/preference/preferenceSchemas'

const KEY = 'feature.api_gateway.port'
const UPSTREAM_PORT = DefaultPreferences.default[KEY]

describe('Zhishu gateway port', () => {
  const dbh = setupTestDatabase()
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    {
      name: 'moves off the port Cherry Studio uses',
      managed: true,
      stored: UPSTREAM_PORT,
      expected: ZHISHU_GATEWAY_PORT
    },
    { name: 'keeps a port that was set on purpose', managed: true, stored: 30000, expected: 30000 },
    { name: 'leaves the upstream build alone', managed: false, stored: UPSTREAM_PORT, expected: UPSTREAM_PORT }
  ])('$name', ({ managed, stored, expected }) => {
    vi.stubGlobal('__ZHISHU_MANAGED__', managed)
    dbh.db.insert(preferenceTable).values({ scope: 'default', key: KEY, value: stored }).run()
    new ZhishuGatewayPortSeeder().run(dbh.db)
    expect(dbh.db.select().from(preferenceTable).where(eq(preferenceTable.key, KEY)).get()?.value).toBe(expected)
  })
})
