import { afterEach, describe, expect, it, vi } from 'vitest'

import { agentProviderService } from '@data/services/AgentProviderService'
import { agentSessionService } from '@data/services/AgentSessionService'
import { bumpZhishuAccountEpoch } from '@main/services/zhishu/zhishuAccountEpoch'

import { LocalConnection } from '../LocalConnection'

vi.mock('../../agentSession/localContext', () => ({
  bindLocalContext: vi.fn(),
  localBindingMatches: () => true,
  localContext: vi.fn()
}))

class TestConnection extends LocalConnection {
  async send() {}
  protected async stop() {}
}

type ConnectionArgs = ConstructorParameters<typeof LocalConnection>
const connect = () =>
  new TestConnection('session', 'agent', {} as ConnectionArgs[2], { kind: 'new' } as unknown as ConnectionArgs[3])

describe('LocalConnection after a change of account', () => {
  afterEach(() => vi.restoreAllMocks())

  it('is rebuilt, since its process still holds the previous account’s key', async () => {
    vi.spyOn(agentProviderService, 'getBinding').mockReturnValue({ enabled: true } as ReturnType<
      typeof agentProviderService.getBinding
    >)
    vi.spyOn(agentSessionService, 'getLocalModel').mockReturnValue(undefined)
    const connection = connect()
    await expect(connection.reconcile()).resolves.toBe('current')

    bumpZhishuAccountEpoch()
    await expect(connection.reconcile()).resolves.toBe('rebuild')
    await expect(connect().reconcile()).resolves.toBe('current')
  })
})
