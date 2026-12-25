import { MockMainPreferenceServiceUtils } from '@test-mocks/main/PreferenceService'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { agentProviderService } from '@data/services/AgentProviderService'
import { agentSessionService } from '@data/services/AgentSessionService'
import { agentTaskRunService } from '@data/services/AgentTaskRunService'
import { bumpZhishuAccountEpoch } from '@main/services/zhishu/zhishuAccountEpoch'

import { LocalClaudeConnection } from '../LocalClaudeConnection'

vi.mock('../../../agentSession/localContext', () => ({
  bindLocalContext: vi.fn(),
  localBindingMatches: () => true,
  localContext: vi.fn()
}))

type ConnectionArgs = ConstructorParameters<typeof LocalClaudeConnection>
const connect = () =>
  new LocalClaudeConnection(
    { sessionId: 'session', agentId: 'agent', localTarget: { kind: 'new' } } as unknown as ConnectionArgs[0],
    {} as ConnectionArgs[1]
  )

// Claude Code does not go through LocalConnection, so its check is a line of its own that a merge can drop unnoticed.
describe('LocalClaudeConnection after a change of account', () => {
  afterEach(() => {
    MockMainPreferenceServiceUtils.resetMocks()
    vi.restoreAllMocks()
  })

  it('is rebuilt, since its process still holds the previous account’s key', async () => {
    // A new connection starts without suggestions; with them on it would be rebuilt for that alone.
    MockMainPreferenceServiceUtils.setPreferenceValue('agent.input.suggestions.enabled', false)
    vi.spyOn(agentProviderService, 'getBinding').mockReturnValue({ enabled: true } as ReturnType<
      typeof agentProviderService.getBinding
    >)
    vi.spyOn(agentSessionService, 'getLocalModel').mockReturnValue(undefined)
    vi.spyOn(agentTaskRunService, 'isRunSession').mockReturnValue(false)
    const connection = connect()
    await expect(connection.reconcile({})).resolves.toBe('current')

    bumpZhishuAccountEpoch()
    await expect(connection.reconcile({})).resolves.toBe('rebuild')
    await expect(connect().reconcile({})).resolves.toBe('current')
  })
})
