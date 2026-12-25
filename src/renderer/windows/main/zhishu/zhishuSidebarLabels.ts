import { cacheService } from '@data/CacheService'
import { getSidebarLayout } from '@renderer/components/Sidebar'
import i18n from '@renderer/i18n/resolver'
import { toZhishuLanguage } from '@shared/data/presets/zhishu'

const SHOWN_KEY = 'zhishu.sidebar.labels_shown'
// Room for the longest name next to its icon: four Chinese characters need 122, “Scheduled Tasks” about 150.
const LABELLED_WIDTH = { 'zh-CN': 132, 'en-US': 160 } as const

/**
 * The upstream sidebar starts as a column of icons, which a newcomer cannot tell apart. Zhishu widens it to show the
 * names, once: a sidebar the user already widened or hid stays, and so does one narrowed again afterwards.
 */
export function showSidebarLabelsOnce(): void {
  if (localStorage.getItem(SHOWN_KEY)) return
  localStorage.setItem(SHOWN_KEY, '1')
  if (getSidebarLayout(cacheService.getPersist('ui.sidebar.width')) === 'icon') {
    cacheService.setPersist('ui.sidebar.width', LABELLED_WIDTH[toZhishuLanguage(i18n.language)])
  }
}
