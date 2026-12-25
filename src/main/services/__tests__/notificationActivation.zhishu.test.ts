import { afterEach, expect, it, vi } from 'vitest'

import { application } from '@application'
import { notificationRecordService } from '@data/services/NotificationRecordService'
import { ZHISHU_TASKS_SPEND_LIMIT_NOTIFICATION_KIND } from '@shared/data/presets/zhishuTasks'

vi.mock('../zhishu/ZhishuAccountService', () => ({
  zhishuAccountService: { getStatus: () => ({ site: 'https://site.test' }) }
}))

import { activateNotification } from '../notificationActivation'

afterEach(() => vi.restoreAllMocks())

// The notice names no task, so without its own way out the click would do nothing.
it('opens the page of the account’s own site where the spending limit is raised', async () => {
  vi.spyOn(notificationRecordService, 'getById').mockReturnValue({
    id: 'c4519cf1-0405-4eb1-a18c-17b263872413',
    eventKey: 'zhishu:tasks-spend-limit:2026-12-24',
    category: 'usage',
    kind: ZHISHU_TASKS_SPEND_LIMIT_NOTIFICATION_KIND,
    title: 'Scheduled tasks were skipped',
    message: '',
    createdAt: 1,
    readAt: null,
    dismissedAt: null,
    target: null
  })
  const markRead = vi.spyOn(notificationRecordService, 'markRead').mockImplementation(() => {})
  await activateNotification('c4519cf1-0405-4eb1-a18c-17b263872413')
  expect(markRead).toHaveBeenCalledOnce()
  const { openWebsite } = application.get('MainWindowService')
  expect(openWebsite).toHaveBeenCalledExactlyOnceWith('https://site.test/keys', true)
})
