import { and, eq } from 'drizzle-orm'

import { preferenceTable } from '@data/db/schemas/preference'
import type { DbType, ISeeder } from '@data/db/types'
import { DefaultPreferences } from '@shared/data/preference/preferenceSchemas'
import { createSidebarShortcutId, type SidebarShortcutTarget } from '@shared/data/preference/preferenceTypes'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

function appShortcut(resourceId: string) {
  const target: SidebarShortcutTarget = { kind: 'resource', locator: { providerId: 'core.app', resourceId } }
  return { type: 'shortcut' as const, id: createSidebarShortcutId(target), target }
}

/** The list a new install starts with, before this seeder. */
function isUpstreamDefault(items: readonly unknown[]): boolean {
  const defaults = DefaultPreferences.default['ui.sidebar_shortcut']
  return (
    items.length === defaults.length &&
    defaults.every(({ id }, index) => (items[index] as { id?: string } | null)?.id === id)
  )
}

/**
 * The Zhishu build hides the knowledge base, so its default sidebar slot goes to the skill square, and it keeps
 * scheduled tasks on the sidebar of a new install, which the upstream defaults no longer do.
 */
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
    const items = [...row.value]
    const knowledgeIndex = items.findIndex((item) => appId(item) === 'knowledge')
    if (knowledgeIndex >= 0) {
      const hasSkillSquare = items.some((item) => appId(item) === 'marketplace')
      items.splice(knowledgeIndex, 1, ...(hasSkillSquare ? [] : [appShortcut('marketplace')]))
    } else if (isUpstreamDefault(items) && !items.some((item) => appId(item) === 'scheduled_tasks')) {
      items.splice(items.findIndex((item) => appId(item) === 'assistants') + 1, 0, appShortcut('scheduled_tasks'))
    } else {
      return
    }
    db.update(preferenceTable).set({ value: items }).where(scope).run()
  }
}
