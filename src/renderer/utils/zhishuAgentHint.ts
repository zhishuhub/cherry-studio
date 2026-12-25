import type { TFunction } from 'i18next'

import { BUILTIN_AGENT_ROLE } from '@shared/ai/builtinAgent'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import type { AgentEntity } from '@shared/data/types/agent'

/** What each coding tool the site offers is for; the keys are local agent preset ids. */
const CODING_TOOL_HINTS = new Map<string | undefined, string>([
  ['claude', 'zhishu.agent_hint.claude'],
  ['codex', 'zhishu.agent_hint.codex'],
  ['opencode', 'zhishu.agent_hint.opencode'],
  ['grok-build', 'zhishu.agent_hint.grok_build'],
  ['deepseek-harness', 'zhishu.agent_hint.deepseek_harness']
])

/**
 * Zhishu build: a few words beside an agent's name in the picker, so a beginner can tell the general assistant from
 * the coding tools. Agents the user made need none: they know what those are for.
 */
export function zhishuAgentHint(
  agent: Pick<AgentEntity, 'configuration' | 'localRuntime'>,
  t: TFunction
): string | undefined {
  if (!isZhishuManaged()) return undefined
  if (agent.localRuntime) return t(CODING_TOOL_HINTS.get(agent.localRuntime.presetId) ?? 'zhishu.agent_hint.coding')
  return agent.configuration?.builtin_role === BUILTIN_AGENT_ROLE.ASSISTANT
    ? t('zhishu.agent_hint.assistant')
    : undefined
}
