import { application } from '@application'
import { t } from '@main/i18n'
import { ZHISHU_TASKS_SPEND_LIMIT_NOTIFICATION_KIND } from '@shared/data/presets/zhishuTasks'

import { zhishuAccountService } from './ZhishuAccountService'

/**
 * Zhishu Workbench: a scheduled task was skipped because the spending limit is used up. Nobody is watching when that
 * happens, and without a word a daily briefing just stops coming. A click on the notice opens the site's keys page.
 */
export function notifyTaskSkippedOverLimit(): void {
  const now = new Date()
  const day = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`
  // One record per day, however many tasks come due: a second publish with the same key is ignored.
  void application.get('NotificationService').publish({
    eventKey: `zhishu:tasks-spend-limit:${day}`,
    category: 'usage',
    kind: ZHISHU_TASKS_SPEND_LIMIT_NOTIFICATION_KIND,
    createdAt: now.getTime(),
    title: t('notification.zhishu.tasks_spend_limit_title'),
    message: t('notification.zhishu.tasks_spend_limit_message')
  })
}

/** The page of the account's own site where the limit is raised; the renderer has `openZhishuKeysPage` for it. */
export async function openSpendLimitPage(): Promise<void> {
  await application.get('MainWindowService').openWebsite(`${zhishuAccountService.getStatus().site}/keys`, true)
}
