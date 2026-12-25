import { MockApplicationUtils } from '@test-mocks/main/application'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ConversationCompletedEvent } from '@main/ai/streamManager'
import type { ApprovalRequestedEvent } from '@main/ai/types'
import { BaseService } from '@main/core/lifecycle'

const flash = vi.hoisted(() => vi.fn())
vi.mock('@main/i18n', () => ({ t: (key: string) => key }))
vi.mock('../zhishu/zhishuAttention', () => ({ flashZhishuTaskbar: flash }))
vi.mock('../notificationActivation', () => ({ resolveNotificationConversationName: () => 'Weekly report' }))

import { ConversationNotificationService } from '../ConversationNotificationService'

describe('Zhishu conversation notifications', () => {
  const publish = vi.fn()
  const noEvents = () => ({ dispose: () => {} })
  let complete: (event: ConversationCompletedEvent) => void
  let requestApproval: (event: ApprovalRequestedEvent) => void
  let service: ConversationNotificationService

  beforeEach(async () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    BaseService.resetInstances()
    publish.mockReset()
    flash.mockReset()
    MockApplicationUtils.setService('NotificationService', { publish, deliverConversationNotification: vi.fn() })
    MockApplicationUtils.setService('AgentSessionRuntimeService', { onApprovalRequested: noEvents })
    MockApplicationUtils.setService('AiStreamManager', {
      onConversationUnsuccessful: noEvents,
      onConversationCompleted: (listener: typeof complete) => {
        complete = listener
        return { dispose: () => {} }
      },
      onApprovalRequested: (listener: typeof requestApproval) => {
        requestApproval = listener
        return { dispose: () => {} }
      }
    })
    service = new ConversationNotificationService()
    await service._doInit()
  })

  afterEach(async () => {
    await service._doStop()
    MockApplicationUtils.resetServices()
    vi.unstubAllGlobals()
  })

  it('names the finished task in the popup and keeps the answer for the notification center', () => {
    complete({ topicId: 'topic-1', turnId: 'turn-1', completedAt: 1, responseText: 'Done. The total is 42.' })
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Weekly report',
        target: expect.objectContaining({ replyPreview: 'The total is 42.' })
      }),
      expect.anything()
    )
    expect(flash).not.toHaveBeenCalled()
  })

  it('flashes the taskbar when a task waits for approval', () => {
    requestApproval({ topicId: 'topic-1', approvalId: 'approval-1', requestedAt: 1 })
    expect(flash).toHaveBeenCalledTimes(1)
  })
})
