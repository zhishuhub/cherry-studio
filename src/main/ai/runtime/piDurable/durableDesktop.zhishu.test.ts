import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import type * as DurableTools from '@earendil-works/pi-durable/tools'
import { setupTestDatabase } from '@test-helpers/db'
import { MockApplicationUtils } from '@test-mocks/main/application'
import { MockMainPreferenceServiceUtils } from '@test-mocks/main/PreferenceService'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { application } from '@application'
import { userModelTable } from '@data/db/schemas/userModel'
import { userProviderTable } from '@data/db/schemas/userProvider'
import { agentService } from '@data/services/AgentService'
import { agentSessionService } from '@data/services/AgentSessionService'
import { agentWorkspaceService } from '@data/services/AgentWorkspaceService'
import { ZHISHU_PROVIDER_ID } from '@shared/data/presets/zhishu'
import { ENDPOINT_TYPE } from '@shared/data/types/model'

import { TerminalTools } from '../terminal/TerminalTools'
import { prepareDurableDesktop } from './durableDesktop'

type ShellTool = ReturnType<typeof DurableTools.createBashTool>
type ExecuteArgs = Parameters<ShellTool['execute']>

/** Takes the place of PowerShell itself, so it sees the command the way the shell would. */
const runPowerShell = vi.hoisted(() => vi.fn<(...args: ExecuteArgs) => void>())
vi.mock('@earendil-works/pi-durable/tools', async (load) => {
  const tools = await load<typeof DurableTools>()
  return { ...tools, createPowerShellTool: () => ({ ...tools.createPowerShellTool(), execute: runPowerShell }) }
})
vi.mock('@main/utils/shellEnv', () => ({
  getShellEnv: vi.fn(async (): Promise<Record<string, string>> => ({})),
  getPathFromEnvironment: vi.fn(() => undefined)
}))

// This build hides every provider but its own, so a made-up one would not be found.
const MODEL = `${ZHISHU_PROVIDER_ID}::default-model` as const

// What the two wrappers do is tested next to them. Each hangs on one line of durableDesktop.ts, though: without it
// nothing fails, spreadsheets only take minutes again and Chinese text files come out unreadable.
describe('the commands of an agent in the Zhishu build', () => {
  const dbh = setupTestDatabase()
  let root: string

  beforeEach(() => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zhishu-durable-desktop-'))
    const getPath = vi.mocked(application.getPath).getMockImplementation()!
    vi.spyOn(application, 'getPath').mockImplementation((key, file) => {
      if (key === 'feature.agents.command_parser_assets') return getPath(key, file)
      if (key.startsWith('feature.agents.')) return path.join(root, key, file ?? '')
      if (key === 'feature.provider_registry.data') return path.resolve('packages/provider-registry/data', file ?? '')
      return getPath(key, file)
    })
    MockApplicationUtils.setService('McpCatalogService', {
      listTools: () => [],
      warmToolsCache: async () => {},
      onToolsCacheUpdated: () => ({ dispose() {} })
    })
    MockApplicationUtils.setService('McpRuntimeService', {
      getConnectedServerInstructions: () => undefined,
      onCatalogChanged: () => ({ dispose() {} }),
      onResourceUpdated: () => ({ dispose() {} })
    })
    MockApplicationUtils.setService('ApiGatewayService', { getInternalGatewayOrigin: () => undefined })
    MockApplicationUtils.setService('AgentSessionRuntimeService', {
      getInteractionState: () => ({ currentTurn: 'interactive', userResponse: 'stream' }),
      getTurnTrustedNotifyChannels: () => undefined
    })
    MockMainPreferenceServiceUtils.setPreferenceValue('chat.default_model_id', MODEL)
    // Browser and computer automation need a live Electron session.
    MockMainPreferenceServiceUtils.setPreferenceValue('app.browser.agent_control.enabled', false)
    MockMainPreferenceServiceUtils.setPreferenceValue('app.computer_use.agent_control.enabled', false)
    dbh.db
      .insert(userProviderTable)
      .values({
        providerId: ZHISHU_PROVIDER_ID,
        name: 'Zhishu',
        isEnabled: true,
        orderKey: 'a0',
        endpointConfigs: { [ENDPOINT_TYPE.OPENAI_CHAT_COMPLETIONS]: { baseUrl: 'https://openai.test/v1' } },
        defaultChatEndpoint: ENDPOINT_TYPE.OPENAI_CHAT_COMPLETIONS
      })
      .run()
    dbh.db
      .insert(userModelTable)
      .values({
        id: MODEL,
        providerId: ZHISHU_PROVIDER_ID,
        modelId: 'default-model',
        name: 'Default Model',
        capabilities: [],
        supportsStreaming: true,
        orderKey: 'a0'
      })
      .run()
  })

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true })
    MockApplicationUtils.resetServices()
    MockMainPreferenceServiceUtils.resetMocks()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const open = () => {
    const agent = agentService.createAgentWithId('agent', { type: 'pi-durable', name: 'Agent', model: MODEL })
    const workspace = agentWorkspaceService.findOrCreateByPath(root)
    const session = agentSessionService.create({
      agentId: agent.id,
      name: 'Session',
      workspace: { type: 'user', workspaceId: workspace.id }
    })
    return prepareDurableDesktop({ sessionId: session.id, agentId: agent.id, modelId: MODEL })
  }

  it('run with the Python settings of this build', async () => {
    const bind = vi.spyOn(TerminalTools.prototype, 'bindDurable')
    const desktop = await open()
    try {
      const { env } = bind.mock.contexts[0] as TerminalTools
      expect(env).toMatchObject({ PYTHONIOENCODING: 'utf-8', UV_HTTP_TIMEOUT: '60' })
    } finally {
      await desktop.close()
    }
  })

  // The tool is there on Windows only; the release build runs these tests there too.
  it.runIf(process.platform === 'win32')('write readable text files from PowerShell', async () => {
    const desktop = await open()
    try {
      const powershell = desktop.registry
        .snapshot()
        .installed()
        .flatMap((extension) => extension.tools ?? [])
        .find((tool) => tool.name === 'powershell') as unknown as ShellTool
      const api = { conversationId: 'conversation', taskId: 1, callId: 'call', env: {} }
      await powershell.execute(
        { command: 'Get-Date > now.txt' },
        api as unknown as ExecuteArgs[1],
        {} as ExecuteArgs[2]
      )
      expect(runPowerShell.mock.calls[0][0].command).toMatch(/'Out-File:Encoding'.*\nGet-Date > now\.txt$/)
    } finally {
      await desktop.close()
    }
  })
})
