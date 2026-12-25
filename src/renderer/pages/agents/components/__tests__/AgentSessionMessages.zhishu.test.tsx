import { render } from '@testing-library/react'
import type { PropsWithChildren } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { GetAgentResponse } from '@renderer/types/agent'

import AgentSessionMessages from '../AgentSessionMessages'

const listValue = vi.hoisted(() => vi.fn((_params: unknown) => ({ state: {}, actions: {}, meta: {} })))

vi.mock('@renderer/components/chat/messages/MessageList', () => ({ default: () => null }))
vi.mock('@renderer/components/chat/messages/MessageListProvider', () => ({
  MessageListProvider: ({ children }: PropsWithChildren) => children
}))
vi.mock('@renderer/data/hooks/usePreference', () => ({ usePreference: () => ['anchor'] }))
vi.mock('@renderer/hooks/agent/useSession', () => ({ useSession: () => ({ session: undefined }) }))
vi.mock('../../messages/agentMessageListAdapter', () => ({ useAgentMessageListProviderValue: listValue }))
vi.mock('@renderer/ipc', () => ({ ipcApi: { request: vi.fn(), on: vi.fn(() => () => {}) } }))

function showsLineCounts(type: GetAgentResponse['type']) {
  render(
    <AgentSessionMessages
      agentId="agent-1"
      sessionId="session-1"
      messages={[]}
      activeAgent={{ id: 'agent-1', name: 'Agent', type } as GetAgentResponse}
      partsByMessageId={{}}
      isLoading={false}
    />
  )
  return (listValue.mock.lastCall?.[0] as { showTurnDiffBars: boolean }).showTurnDiffBars
}

beforeEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', true))
afterEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', false))

it('keeps the line counts below an answer to coding tools', () => {
  expect(showsLineCounts('local')).toBe(true)
  expect(showsLineCounts('pi-durable')).toBe(false)
  expect(showsLineCounts('claude-code')).toBe(false)
})

it('leaves other builds alone', () => {
  vi.stubGlobal('__ZHISHU_MANAGED__', false)
  expect(showsLineCounts('pi-durable')).toBe(true)
})
