import { beforeEach, describe, expect, it, vi } from 'vitest'

import { toast } from '@renderer/services/toast'

import { setUpZhishuLocalAgents } from '../zhishuLocalAgents'

const mocks = vi.hoisted(() => ({ request: vi.fn(), versions: {} as Record<string, Record<string, unknown>> }))

vi.mock('@renderer/ipc', () => ({ ipcApi: { request: mocks.request } }))
// Every coding tool is already set up, so only the upgrades are left to do.
vi.mock('@data/DataApiService', () => ({
  dataApiService: {
    get: vi.fn(async () => ({
      items: ['claude', 'codex', 'opencode', 'grok-build', 'deepseek-harness'].map((presetId) => ({
        localRuntime: { presetId }
      }))
    }))
  }
}))
vi.mock('@renderer/services/mainWindowNavigation', () => ({ openRoute: vi.fn() }))
vi.mock('@renderer/services/toast', () => ({ toast: { info: vi.fn(), warning: vi.fn() } }))

const installs = () => mocks.request.mock.calls.filter(([route]) => route === 'ai.local_agents.install')

describe('setUpZhishuLocalAgents', () => {
  beforeEach(() => {
    localStorage.clear()
    mocks.versions = {}
    vi.mocked(toast.warning).mockClear()
    mocks.request.mockReset().mockImplementation(async (route: string, { presetId }: { presetId: string }) => {
      if (route === 'ai.local_agents.version') return mocks.versions[presetId] ?? { canUpgrade: false }
      if (route === 'ai.local_agents.install') return { ok: true, reused: false, path: `/acp/bin/${presetId}` }
      throw new Error(`Unexpected request: ${route}`)
    })
  })

  it('upgrades a Codex that is too old to offer reasoning levels for the current GPT model', async () => {
    mocks.versions.codex = { current: '0.177.1', latest: '0.180.0', canUpgrade: true }
    await setUpZhishuLocalAgents(async () => {})
    expect(installs()).toEqual([['ai.local_agents.install', { presetId: 'codex', targetVersion: '0.180.0' }]])
  })

  it("upgrades a Claude Code that is too old to start on the site's key", async () => {
    mocks.versions.claude = { current: '2.1.300', latest: '2.1.360', canUpgrade: true }
    await setUpZhishuLocalAgents(async () => {})
    expect(installs()).toEqual([['ai.local_agents.install', { presetId: 'claude', targetVersion: '2.1.360' }]])
  })

  it.each([
    ['new enough', { current: '0.178.0', latest: '0.180.0', canUpgrade: true }],
    ['installed in a way this app cannot upgrade', { current: '0.177.1', latest: '0.180.0', canUpgrade: false }],
    ['not installed', { canUpgrade: false }]
  ])('leaves a Codex that is %s alone', async (_case, version) => {
    mocks.versions.codex = version
    await setUpZhishuLocalAgents(async () => {})
    expect(installs()).toEqual([])
  })

  it('says once what to do about a Codex that stays too old, and still looks after Claude Code', async () => {
    mocks.versions.codex = { current: '0.177.1', latest: '0.180.0', canUpgrade: false }
    mocks.versions.claude = { current: '2.1.300', latest: '2.1.360', canUpgrade: true }
    await setUpZhishuLocalAgents(async () => {})
    await setUpZhishuLocalAgents(async () => {})
    expect(toast.warning).toHaveBeenCalledTimes(1)
    expect(installs()[0]).toEqual(['ai.local_agents.install', { presetId: 'claude', targetVersion: '2.1.360' }])
  })
})
