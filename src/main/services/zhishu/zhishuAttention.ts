import { app, type BrowserWindow } from 'electron'

import { application } from '@application'
import { isMac } from '@main/core/platform'
import { WindowType } from '@main/core/window/types'
import { getFullChromeWindowInfos } from '@main/utils/fullChromeWindows'

const flashing = new WeakSet<BrowserWindow>()

/**
 * The taskbar button flashes (the Dock icon bounces once on macOS) while a task waits for the user's approval and no
 * window of the app is in front: the system notification is gone after a few seconds and focus mode hides it, and the
 * task stands still until somebody answers. Follows the switch of that notification.
 */
export function flashZhishuTaskbar(): void {
  if (!application.get('PreferenceService').get('app.notification.assistant.enabled')) return
  if (getFullChromeWindowInfos().some((window) => window.isFocused)) return
  if (isMac) {
    app.dock?.bounce('informational')
    return
  }
  const window = application.get('WindowManager').getWindowsByType(WindowType.Main).at(0)
  if (!window) return
  window.flashFrame(true)
  if (flashing.has(window)) return
  flashing.add(window)
  window.once('focus', () => {
    flashing.delete(window)
    window.flashFrame(false)
  })
}
