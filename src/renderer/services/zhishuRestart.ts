import { loggerService } from '@logger'
import i18n from '@renderer/i18n/resolver'
import { ipcApi } from '@renderer/ipc'
import { popup } from '@renderer/services/popup'

const logger = loggerService.withContext('zhishuRestart')

/**
 * Asked before a restart to update. Quitting asks the same in main, but the updater quits without it, and a task that
 * ran for an hour would be gone. True when nothing is running or the user restarts anyway, and when that can't be told:
 * the question must never stand in the way of an update.
 */
export async function confirmZhishuRestart(): Promise<boolean> {
  let running = false
  try {
    running = await ipcApi.request('zhishu.has_running_tasks')
  } catch (error) {
    logger.warn('Checking for running tasks before the update failed', error as Error)
  }
  if (!running) return true
  return popup.confirm({
    title: i18n.t('zhishu.update.tasks_running_title'),
    content: i18n.t('zhishu.update.tasks_running_content'),
    okText: i18n.t('zhishu.update.restart_now'),
    cancelText: i18n.t('zhishu.update.wait_for_tasks'),
    centered: true
  })
}
