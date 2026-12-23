import { and, eq } from 'drizzle-orm'

import { preferenceTable } from '@data/db/schemas/preference'
import type { DbType, ISeeder } from '@data/db/types'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

/** Export menu entry of each note app → the setting that is filled in once the user has set the app up. */
const NOTE_APPS = {
  'data.export.menus.notion': 'data.integration.notion.api_key',
  'data.export.menus.yuque': 'data.integration.yuque.token',
  'data.export.menus.joplin': 'data.integration.joplin.token',
  'data.export.menus.obsidian': 'data.integration.obsidian.default_vault',
  'data.export.menus.siyuan': 'data.integration.siyuan.api_url'
}

/**
 * The export menus list five note apps by default, which do nothing until set up. The Zhishu build starts with the
 * ones the user has not set up switched off; Settings → Data → Export menu switches them back on.
 */
export class ZhishuExportMenuSeeder implements ISeeder {
  readonly name = 'zhishu-export-menu'
  readonly version = '1'
  readonly description = 'Switch off export menu entries of note apps that are not set up in the Zhishu build'

  run(db: DbType): void {
    if (!isZhishuManaged()) return
    const scope = (key: string) => and(eq(preferenceTable.scope, 'default'), eq(preferenceTable.key, key))
    for (const [menuKey, setUpKey] of Object.entries(NOTE_APPS)) {
      if (db.select().from(preferenceTable).where(scope(setUpKey)).get()?.value) continue
      db.update(preferenceTable).set({ value: false }).where(scope(menuKey)).run()
    }
  }
}
