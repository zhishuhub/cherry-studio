import type { TFunction } from 'i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { zhishuAgentHint } from '../zhishuAgentHint'

const t = ((key: string) => key) as TFunction
const codingTool = (presetId?: string) => ({ localRuntime: { presetId } })
const agent = (builtin_role?: 'assistant') => ({ configuration: { builtin_role } })
const hint = (value: object) => zhishuAgentHint(value as Parameters<typeof zhishuAgentHint>[0], t)

describe('zhishuAgentHint', () => {
  beforeEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', true))
  afterEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', undefined))

  it('tells the built-in assistant from the coding tools', () => {
    expect(hint(agent('assistant'))).toBe('zhishu.agent_hint.assistant')
    expect(hint(codingTool('claude'))).toBe('zhishu.agent_hint.claude')
    expect(hint(codingTool('grok-build'))).toBe('zhishu.agent_hint.grok_build')
  })

  it('still says a tool the site does not know is for coding', () => {
    expect(hint(codingTool('goose'))).toBe('zhishu.agent_hint.coding')
    expect(hint(codingTool())).toBe('zhishu.agent_hint.coding')
  })

  it('leaves the agents a user made, and other builds, without a hint', () => {
    expect(hint(agent())).toBeUndefined()

    vi.stubGlobal('__ZHISHU_MANAGED__', undefined)
    expect(hint(agent('assistant'))).toBeUndefined()
    expect(hint(codingTool('claude'))).toBeUndefined()
  })
})
