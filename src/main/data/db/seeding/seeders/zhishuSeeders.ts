import { isDeepStrictEqual } from 'node:util'

import { and, between, eq, isNull } from 'drizzle-orm'
import { app } from 'electron'

import { appStateTable } from '@data/db/schemas/appState'
import { assistantTable } from '@data/db/schemas/assistant'
import { preferenceTable } from '@data/db/schemas/preference'
import type { DbType, ISeeder } from '@data/db/types'
import { loggerService } from '@logger'
import { isWin } from '@main/core/platform'
import { DefaultPreferences } from '@shared/data/preference/preferenceSchemas'
import {
  type PreferenceDefaultScopeType,
  type PreferenceKeyType,
  SELECTION_ACTION_RUNNER,
  type SelectionActionItem
} from '@shared/data/preference/preferenceTypes'
import { isZhishuManaged, toZhishuLanguage } from '@shared/data/presets/zhishu'
import { SELECTION_BUILTIN_ACTION_ID } from '@shared/types/selection'

import { SEED_KEY_PREFIX } from '../SeedRunner'
import { ZhishuExportMenuSeeder } from './zhishuExportMenuSeeder'
import { ZhishuSidebarShortcutSeeder } from './zhishuSidebarShortcutSeeder'

const logger = loggerService.withContext('ZhishuSeeders')
const upstream = DefaultPreferences.default

const preference = (key: PreferenceKeyType) => and(eq(preferenceTable.scope, 'default'), eq(preferenceTable.key, key))

function readPreference(db: DbType, key: PreferenceKeyType): unknown {
  return db.select({ value: preferenceTable.value }).from(preferenceTable).where(preference(key)).get()?.value
}

/** Writes `values` over the preferences still at their upstream default, so a choice the user made stays. */
function replaceUpstreamDefaults(db: DbType, values: Partial<PreferenceDefaultScopeType>): void {
  for (const key of Object.keys(values) as PreferenceKeyType[]) {
    if (!isDeepStrictEqual(readPreference(db, key), upstream[key])) continue
    db.update(preferenceTable).set({ value: values[key] }).where(preference(key)).run()
  }
}

/**
 * How a new install starts out. People who already use the app keep the lists and buttons they know, so this never
 * runs for them.
 */
export class ZhishuNewInstallSeeder implements ISeeder {
  readonly name = 'zhishu-new-install'
  readonly version = '1'
  readonly description = 'Lay out lists, composer buttons and the selection toolbar of a new Zhishu install'
  readonly executionPolicy = 'bootstrap-only' as const

  run(db: DbType): void {
    if (!isZhishuManaged()) return
    replaceUpstreamDefaults(db, {
      // Grouped by agent or assistant, the big button of the list creates one; by time it starts a task or a chat.
      'agent.session.display_mode': 'time',
      'topic.tab.display_mode': 'time',
      'agent.input.toolbar.pinned_tools': ['composer:new-session', 'attachment', 'skills', 'permission-mode'],
      'chat.input.toolbar.pinned_tools': [
        'composer:new-conversation',
        'attachment',
        ...(isWin ? ['composer:screenshot'] : []),
        'web-search'
      ],
      // macOS asks for the screen recording permission first, so there the user switches screenshots on. The global
      // shortcut stays off: other software uses the same keys, and the composer has a button.
      ...(isWin && {
        'feature.screenshot.enabled': true,
        'shortcut.screenshot.capture': { ...upstream['shortcut.screenshot.capture'], enabled: false }
      }),
      // Copy has a key everyone knows; its place goes to Polish so the toolbar stays short.
      'feature.selection.action_items': upstream['feature.selection.action_items'].map((item) => {
        if (item.id === SELECTION_BUILTIN_ACTION_ID.REFINE) return { ...item, enabled: true }
        if (item.id === SELECTION_BUILTIN_ACTION_ID.COPY) return { ...item, enabled: false }
        return item
      })
    })
  }
}

/** Defaults that serve everyone better than the upstream ones, applied once to new and existing installs. */
export class ZhishuDefaultsSeeder implements ISeeder {
  readonly name = 'zhishu-defaults'
  readonly version = '1'
  readonly description = 'Keep the archive, stay awake while busy, notify when done, retry no image in the Zhishu build'

  run(db: DbType): void {
    if (!isZhishuManaged()) return
    replaceUpstreamDefaults(db, {
      // 0 keeps archived items until the user empties the archive.
      'data.trash.retention_days': 0,
      'app.power.prevent_sleep_when_busy': true,
      'app.notification.assistant.enabled': true,
      'app.notification.usage.os.enabled': true,
      // The site finishes and charges for a picture even after the connection drops, so a silent retry can cost again.
      'image.retry.max_attempts': 0
    })
  }
}

const REPLY_ACTION_ID = 'zhishu-reply'
const REPLY_ACTION_TEXT = {
  'zh-CN': {
    name: '帮我回',
    prompt:
      '下面是别人发给我的消息。请替我写三条可以直接发出去的回复，分别是客气版、简短版、婉拒版，每条前面写上版本名，语气自然，不要解释：\n\n{{text}}'
  },
  'en-US': {
    name: 'Reply',
    prompt:
      'Someone sent me the message below. Write three replies I can send as they are: a polite one, a short one and one that politely declines. Put the kind of reply before each, keep them natural and do not explain:\n\n{{text}}'
  }
} as const
// The limits of the settings page (see `useSettingsActionsList`).
const MAX_ENABLED_ACTIONS = 8
const MAX_CUSTOM_ACTIONS = 10

/** Adds "write me a reply" to the selection toolbar once, when there is room; removing it is final. */
export class ZhishuSelectionReplySeeder implements ISeeder {
  readonly name = 'zhishu-selection-reply'
  readonly version = '1'
  readonly description = 'Add the reply action to the selection toolbar in the Zhishu build'

  run(db: DbType): void {
    if (!isZhishuManaged()) return
    const key = 'feature.selection.action_items'
    const stored = readPreference(db, key)
    if (!Array.isArray(stored)) return
    const items = stored as Array<SelectionActionItem | null>
    if (items.some((item) => item?.id === REPLY_ACTION_ID)) return
    if (items.filter((item) => item?.enabled).length >= MAX_ENABLED_ACTIONS) return
    if (items.filter((item) => item && !item.isBuiltIn).length >= MAX_CUSTOM_ACTIONS) return
    const reply: SelectionActionItem = {
      id: REPLY_ACTION_ID,
      ...REPLY_ACTION_TEXT[toZhishuLanguage(this.getLanguage(db))],
      icon: 'reply',
      isBuiltIn: false,
      runner: SELECTION_ACTION_RUNNER.DEFAULT,
      enabled: true
    }
    db.update(preferenceTable)
      .set({ value: [...items, reply] })
      .where(preference(key))
      .run()
  }

  private getLanguage(db: DbType): string {
    const chosen = readPreference(db, 'app.language')
    if (typeof chosen === 'string' && chosen) return chosen
    try {
      return app.getPreferredSystemLanguages()[0] ?? ''
    } catch {
      return ''
    }
  }
}

/**
 * New assistants can draw when asked (see `DEFAULT_ASSISTANT_SETTINGS`). An existing user's assistants keep their
 * setting, because drawing costs money, except the one the app itself created.
 */
export class ZhishuAssistantImageSeeder implements ISeeder {
  readonly name = 'zhishu-assistant-image'
  readonly version = '1'
  readonly description = 'Let the assistant that came with the Zhishu build generate images'

  run(db: DbType): void {
    if (!isZhishuManaged()) return
    // Its id is random and the user may have renamed it; only the first run created anything between these two seeds.
    const seededAt = (name: string) =>
      db
        .select({ createdAt: appStateTable.createdAt })
        .from(appStateTable)
        .where(eq(appStateTable.key, SEED_KEY_PREFIX + name))
        .get()?.createdAt
    const start = seededAt('cherryaiDefaultModel')
    const end = seededAt('defaultAssistant')
    if (start === undefined || end === undefined) return
    const assistants = db
      .select({ id: assistantTable.id, settings: assistantTable.settings })
      .from(assistantTable)
      .where(and(between(assistantTable.createdAt, start, end), isNull(assistantTable.deletedAt)))
      .all()
    for (const { id, settings } of assistants) {
      if (!settings || settings.enableGenerateImage) continue
      db.update(assistantTable)
        .set({ settings: { ...settings, enableGenerateImage: true } })
        .where(eq(assistantTable.id, id))
        .run()
    }
  }
}

/** An error in a seeder keeps the app from opening. These only adjust defaults, so one that fails is skipped instead. */
function optional(seeder: ISeeder): ISeeder {
  const { name, version, description, executionPolicy } = seeder
  return {
    name,
    version,
    description,
    executionPolicy,
    run(db) {
      try {
        seeder.run(db)
      } catch (error) {
        logger.error(`Skipped seed "${name}"`, error as Error)
      }
    }
  }
}

/** Everything the Zhishu build seeds on top of the upstream defaults; each one does nothing in other builds. */
export const zhishuSeeders: ISeeder[] = [
  new ZhishuSidebarShortcutSeeder(),
  new ZhishuExportMenuSeeder(),
  new ZhishuNewInstallSeeder(),
  new ZhishuDefaultsSeeder(),
  // After the new-install layout, which only rewrites a toolbar still at its upstream default.
  new ZhishuSelectionReplySeeder(),
  new ZhishuAssistantImageSeeder()
].map(optional)
