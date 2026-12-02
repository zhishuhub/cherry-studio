import { and, eq } from 'drizzle-orm'

import { preferenceTable } from '@data/db/schemas/preference'
import type { DbType, ISeeder } from '@data/db/types'
import { createSidebarShortcutId, type SidebarShortcutTarget } from '@shared/data/preference/preferenceTypes'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

/** The Zhishu build hides the knowledge base, so its default sidebar slot goes to the skill square. */
export class ZhishuSidebarShortcutSeeder implements ISeeder {
  readonly name = 'zhishu-sidebar-shortcut'
  readonly version = '1'
  readonly description = 'Replace the hidden knowledge base shortcut with the skill square in the Zhishu build'

  run(db: DbType): void {
    if (!isZhishuManaged()) return
    const scope = and(eq(preferenceTable.scope, 'default'), eq(preferenceTable.key, 'ui.sidebar_shortcut'))
    const row = db.select().from(preferenceTable).where(scope).get()
    if (!row || !Array.isArray(row.value)) return
    const appId = (item: unknown): string | undefined => {
      const shortcut = item as { target?: { locator?: { providerId?: string; resourceId?: string } } } | null
      return shortcut?.target?.locator?.providerId === 'core.app' ? shortcut.target.locator.resourceId : undefined
    }
    const knowledgeIndex = row.value.findIndex((item) => appId(item) === 'knowledge')
    if (knowledgeIndex < 0) return
    const items = [...row.value]
    if (items.some((item) => appId(item) === 'marketplace')) {
      items.splice(knowledgeIndex, 1)
    } else {
      const target: SidebarShortcutTarget = {
        kind: 'resource',
        locator: { providerId: 'core.app', resourceId: 'marketplace' }
      }
      items.splice(knowledgeIndex, 1, { type: 'shortcut', id: createSidebarShortcutId(target), target })
    }
    db.update(preferenceTable).set({ value: items }).where(scope).run()
  }
}
