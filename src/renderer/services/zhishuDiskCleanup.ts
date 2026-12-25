import { openRoute } from './mainWindowNavigation'

/**
 * Zhishu build: opens the data settings with the clear-cache row in view and marked. Straight to the row, because
 * the button that erases everything sits right below it.
 */
export function openZhishuDiskCleanup(): void {
  openRoute('/settings/data', { panel: 'data', focusId: 'setting-data-data-clear-cache' })
}
