import { useState } from 'react'

import { useMultiplePreferences } from '@data/hooks/usePreference'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

/** Data settings most people never open: S3 and everything that ends in a note app or a Markdown file. */
const RARE_PANELS: ReadonlySet<string> = new Set([
  's3',
  'export_menu',
  'markdown_export',
  'notion',
  'yuque',
  'joplin',
  'obsidian',
  'siyuan'
])

/** The setting that is filled in once the user has set one of them up. */
const SET_UP_KEYS = {
  s3: 'data.backup.s3.endpoint',
  markdown: 'data.export.markdown.path',
  notion: 'data.integration.notion.api_key',
  yuque: 'data.integration.yuque.token',
  joplin: 'data.integration.joplin.token',
  obsidian: 'data.integration.obsidian.default_vault',
  siyuan: 'data.integration.siyuan.api_url'
} as const

type DataMenuItem = { key: string; isDivider?: boolean }

/** The menu without the rare panels and the group titles that would be left with nothing below them. */
export function withoutRarePanels<T extends DataMenuItem>(items: readonly T[]): T[] {
  const kept = items.filter((item) => item.isDivider || !RARE_PANELS.has(item.key))
  return kept.filter((item, index) => !item.isDivider || (index + 1 < kept.length && !kept[index + 1].isDivider))
}

/**
 * The Zhishu build folds the rare data panels behind one 「更多」. They stay in sight for whoever has set one up (a
 * failing S3 backup must be easy to find) and once one was opened, from the settings search for example.
 */
export function useZhishuDataFold(panel: string): {
  folded: boolean
  unfold: () => void
  visible: <T extends DataMenuItem>(items: readonly T[]) => readonly T[]
} {
  const [setUp] = useMultiplePreferences(SET_UP_KEYS)
  const [unfolded, setUnfolded] = useState(false)
  if (!unfolded && RARE_PANELS.has(panel)) setUnfolded(true)

  const folded = isZhishuManaged() && !unfolded && !Object.values(setUp).some(Boolean)
  return {
    folded,
    unfold: () => setUnfolded(true),
    visible: (items) => (folded ? withoutRarePanels(items) : items)
  }
}
