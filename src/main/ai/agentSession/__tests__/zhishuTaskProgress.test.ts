import { beforeEach, describe, expect, it, vi } from 'vitest'

import { BaseService } from '@main/core/lifecycle/BaseService'

const mocks = vi.hoisted(() => ({ applicationGet: vi.fn(), now: 0 }))

vi.mock('@data/services/AgentSessionService', () => ({
  agentSessionService: { getById: vi.fn(), ensureTraceId: () => 'b'.repeat(32) }
}))
vi.mock('@data/services/AgentService', () => ({
  agentService: {
    getAgent: () => ({ id: 'agent-1', type: 'test-runtime', model: 'cherryin::google/gemini-3.6-flash' }),
    onAgentUpdated: () => () => {}
  }
}))
vi.mock('@data/services/AgentSessionMessageService', () => ({
  agentSessionMessageService: {
    branchTip: (_sessionId: string, messageId: string) => messageId,
    linkReply: vi.fn(),
    getLastRuntimeResumeToken: () => null,
    getNativeSessionId: vi.fn(),
    findCrashOrphanedAssistantMessages: () => []
  }
}))
vi.mock('@application', async () => {
  const { mockApplicationFactory } = await import('@test-mocks/main/application')
  const result = mockApplicationFactory()
  const container = result.application.getContainer()
  result.application.get.mockImplementation((name: string) =>
    name === 'RuntimeActivityService' ? container.get(name) : mocks.applicationGet(name)
  )
  return result
})

const { AgentSessionRuntimeService } = await import('../AgentSessionRuntimeService')

describe('steps of sub-agents', () => {
  beforeEach(() => {
    BaseService.resetInstances()
    const cache: Record<string, unknown> = {}
    mocks.applicationGet.mockImplementation((name: string) => {
      if (name === 'CacheService') {
        return {
          getShared: (key: string) => cache[key],
          setShared: (key: string, value: unknown) => {
            cache[key] = value
          },
          deleteShared: vi.fn()
        }
      }
      if (name === 'AiStreamManager') return { retireToolApproval: vi.fn() }
      throw new Error(`Unexpected application.get(${name})`)
    })
    vi.spyOn(performance, 'now').mockImplementation(() => mocks.now)
  })

  it('resend the reply at most every three seconds, while a start or an end is sent at once', () => {
    const service = new AgentSessionRuntimeService()
    service.beginTurn({
      sessionId: 'session-1',
      topicId: 'agent-session:session-1',
      agentId: 'agent-1',
      agentType: 'test-runtime',
      modelId: 'cherryin::google/gemini-3.6-flash' as never,
      assistantMessageId: 'assistant-1',
      traceId: 'a'.repeat(32)
    })
    const internals = service as any
    const entry = internals.entries.get('session-1')
    const recorded: string[] = []
    entry.rootProjections = new Map([
      [
        'context-1',
        {
          taskEvent: (data: { event: string }) => {
            recorded.push(data.event)
            return 'assistant-1'
          },
          toolCallMessageId: () => 'assistant-1',
          retireToolApproval: () => false,
          replyEntries: () => []
        }
      ]
    ])
    const publish = vi.spyOn(internals, 'publishRootMessage').mockImplementation(() => {})
    const send = (at: number, taskId: string, event: string, status = 'in_progress') => {
      mocks.now = at
      publish.mockClear()
      internals.handleRuntimeEvent(entry, {
        type: 'background-task-event',
        data: { event, taskId, toolUseId: `spawn-${taskId}`, status, title: `${taskId} at ${at}` }
      })
      return publish.mock.calls.length
    }

    expect(send(0, 'a', 'started')).toBe(1)
    expect(send(100, 'a', 'progress')).toBe(1)
    expect(send(200, 'a', 'progress')).toBe(0)
    expect(send(300, 'b', 'started')).toBe(1)
    expect(send(400, 'b', 'progress')).toBe(0)
    expect(send(500, 'b', 'updated')).toBe(1)
    expect(send(3_100, 'b', 'progress')).toBe(1)
    expect(send(3_200, 'a', 'progress')).toBe(0)
    expect(send(3_300, 'a', 'notification', 'completed')).toBe(1)
    // The reply itself takes in every step, so the next time it is sent or saved nothing is missing.
    expect(recorded).toHaveLength(9)
  })
})
