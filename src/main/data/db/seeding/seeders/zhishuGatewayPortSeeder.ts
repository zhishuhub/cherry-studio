import { and, eq } from 'drizzle-orm'

import { preferenceTable } from '@data/db/schemas/preference'
import type { DbType, ISeeder } from '@data/db/types'
import { DefaultPreferences } from '@shared/data/preference/preferenceSchemas'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

const PORT_KEY = 'feature.api_gateway.port'
export const ZHISHU_GATEWAY_PORT = 23433

/**
 * Phones connect to this port. Cherry Studio can be installed next to this app and listens on the same default, and the
 * Zhishu build has no page to change it, so it starts on a port of its own.
 */
export class ZhishuGatewayPortSeeder implements ISeeder {
  readonly name = 'zhishu-gateway-port'
  readonly version = '1'
  readonly description = 'Give the Zhishu build a gateway port that does not clash with Cherry Studio'

  run(db: DbType): void {
    if (!isZhishuManaged()) return
    const row = and(eq(preferenceTable.scope, 'default'), eq(preferenceTable.key, PORT_KEY))
    if (db.select().from(preferenceTable).where(row).get()?.value !== DefaultPreferences.default[PORT_KEY]) return
    db.update(preferenceTable).set({ value: ZHISHU_GATEWAY_PORT }).where(row).run()
  }
}
