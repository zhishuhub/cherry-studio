import { isZhishuManaged, ZHISHU_PROVIDER_ID } from '@shared/data/presets/zhishu'
import type { ZhishuTool } from '@shared/ipc/schemas/zhishu'
import { CodeCli } from '@shared/types/codeCli'

// One local agent per site group, keyed by local agent preset id (DeepSeek Harness's CodeCli id is the same).
// The app has no Gemini CLI any more, so the Gemini group goes through OpenCode.
const ZHISHU_TOOL_BY_AGENT = new Map<string, ZhishuTool>([
  ['claude', 'claude'],
  ['codex', 'codex'],
  ['opencode', 'gemini'],
  ['grok-build', 'grok'],
  [CodeCli.DEEPSEEK_HARNESS, 'deepseek']
])

/** The local agents the Zhishu build offers: the ones the site has a per-tool key for. */
export function isZhishuCliTool(presetId: string): boolean {
  return ZHISHU_TOOL_BY_AGENT.has(presetId)
}

/**
 * The site tool whose own key (`zhishu.get_tool_key`) this local agent runs on instead of the account key, so the
 * site bills each tool apart. Undefined outside the Zhishu build and for any other provider.
 */
export function zhishuToolFor(presetId: string, providerId: string): ZhishuTool | undefined {
  return isZhishuManaged() && providerId === ZHISHU_PROVIDER_ID ? ZHISHU_TOOL_BY_AGENT.get(presetId) : undefined
}
