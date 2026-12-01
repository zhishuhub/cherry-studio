import i18n from '@renderer/i18n/resolver'
import { zhishuSkillDisplayName } from '@shared/data/presets/zhishu'
import { getMcpServerDisplayName } from '@shared/utils/mcp'

/** An MCP server's identity name as the UI shows it in the current language. */
export function mcpServerDisplayName(name: string): string {
  return getMcpServerDisplayName(name, i18n.language)
}

/** A skill name the model passed as the UI shows it in the current language. */
export function skillDisplayName(name: string): string {
  return zhishuSkillDisplayName(name, i18n.language)
}
