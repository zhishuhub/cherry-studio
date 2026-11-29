import { isZhishuManaged, ZHISHU_PROVIDER_ID } from '@shared/data/presets/zhishu'
import type { ZhishuTool } from '@shared/ipc/schemas/zhishu'
import { CodeCli } from '@shared/types/codeCli'

// One CLI per site group; Grok goes through OpenCode since the app has no grok-app integration.
const ZHISHU_TOOL_BY_CLI = new Map<string, ZhishuTool>([
  [CodeCli.CLAUDE_CODE, 'claude'],
  [CodeCli.OPENAI_CODEX, 'codex'],
  [CodeCli.GEMINI_CLI, 'gemini'],
  [CodeCli.DEEPSEEK_HARNESS, 'deepseek'],
  [CodeCli.OPEN_CODE, 'grok']
])

/** The code tools the Zhishu build offers: the ones the site has a per-tool key for. */
export function isZhishuCliTool(cliTool: string): boolean {
  return ZHISHU_TOOL_BY_CLI.has(cliTool)
}

/**
 * The site tool whose own key (`zhishu.get_tool_key`) this CLI config carries instead of the account key, so the
 * site bills each tool apart. Undefined outside the Zhishu build and for any other provider.
 */
export function zhishuToolFor(cliTool: string, providerId: string): ZhishuTool | undefined {
  return isZhishuManaged() && providerId === ZHISHU_PROVIDER_ID ? ZHISHU_TOOL_BY_CLI.get(cliTool) : undefined
}
