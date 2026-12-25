import { isZhishuManaged } from '@shared/data/presets/zhishu'

import type { SettingsSearchEntry } from '../settingsSearch/types'

export const route = '/settings/websearch'

/** The page was called 网络搜索 before and other apps say 网页搜索; the menu title alone would miss both. */
export const entries: SettingsSearchEntry[] = isZhishuManaged()
  ? [
      {
        anchorId: 'providers',
        titleKey: 'settings.tool.websearch.providers',
        descriptionKey: 'settings.tool.websearch.description',
        aliases: ['网络搜索', '网页搜索', '上网搜索', 'internet search']
      }
    ]
  : []
