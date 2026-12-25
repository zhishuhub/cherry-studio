import i18n from '@renderer/i18n/resolver'
import { isZhishuManaged, toZhishuLanguage, zhishuSkillDisplayName } from '@shared/data/presets/zhishu'
import { BuiltinMcpServerNames } from '@shared/utils/mcp'

/** Bundled MCP servers as the Zhishu build names them in the UI: the settings rows and the agent runtime servers. */
const ZHISHU_MCP_SERVER_DISPLAY_NAMES: Record<string, Record<'zh-CN' | 'en-US', string>> = {
  [BuiltinMcpServerNames.flomo]: { 'zh-CN': 'flomo 笔记', 'en-US': 'flomo' },
  [BuiltinMcpServerNames.qveris]: { 'zh-CN': 'QVeris', 'en-US': 'QVeris' },
  [BuiltinMcpServerNames.mcpAutoInstall]: { 'zh-CN': '自动安装 MCP', 'en-US': 'MCP auto-install' },
  [BuiltinMcpServerNames.memory]: { 'zh-CN': '记忆', 'en-US': 'Memory' },
  [BuiltinMcpServerNames.sequentialThinking]: { 'zh-CN': '分步思考', 'en-US': 'Step-by-step thinking' },
  [BuiltinMcpServerNames.braveSearch]: { 'zh-CN': 'Brave 搜索', 'en-US': 'Brave Search' },
  [BuiltinMcpServerNames.fetch]: { 'zh-CN': '读网页', 'en-US': 'Read web pages' },
  [BuiltinMcpServerNames.filesystem]: { 'zh-CN': '文件系统', 'en-US': 'File system' },
  [BuiltinMcpServerNames.difyKnowledge]: { 'zh-CN': 'Dify 知识库', 'en-US': 'Dify Knowledge' },
  [BuiltinMcpServerNames.python]: { 'zh-CN': '运行 Python', 'en-US': 'Run Python' },
  [BuiltinMcpServerNames.didiMcp]: { 'zh-CN': '滴滴出行', 'en-US': 'DiDi' },
  [BuiltinMcpServerNames.browser]: { 'zh-CN': '浏览器', 'en-US': 'Browser' },
  [BuiltinMcpServerNames.nowledgeMem]: { 'zh-CN': 'Nowledge 记忆', 'en-US': 'Nowledge Mem' },
  'cherry-tools': { 'zh-CN': '内置工具', 'en-US': 'Built-in tools' },
  browser: { 'zh-CN': '浏览器', 'en-US': 'Browser' },
  computer: { 'zh-CN': '电脑操作', 'en-US': 'Computer Use' },
  automation: { 'zh-CN': '自动操作', 'en-US': 'Automation' },
  'agent-memory': { 'zh-CN': '记忆', 'en-US': 'Memory' },
  skills: { 'zh-CN': '技能', 'en-US': 'Skills' },
  'mcp-manager': { 'zh-CN': 'MCP 管理', 'en-US': 'MCP manager' },
  assistant: { 'zh-CN': '智枢助手', 'en-US': 'Zhishu Assistant' },
  'assistant-files': { 'zh-CN': '文件', 'en-US': 'Files' },
  doctor: { 'zh-CN': '诊断', 'en-US': 'Diagnostics' },
  [BuiltinMcpServerNames.kling]: { 'zh-CN': '可灵（国际）', 'en-US': 'Kling' },
  [BuiltinMcpServerNames.klingCn]: { 'zh-CN': '可灵', 'en-US': 'Kling (China)' },
  workspace: { 'zh-CN': '任务和智能体', 'en-US': 'Tasks and agents' },
  knowledge: { 'zh-CN': '知识库', 'en-US': 'Knowledge base' },
  schedules: { 'zh-CN': '定时任务', 'en-US': 'Scheduled tasks' },
  extensions: { 'zh-CN': '技能和工具', 'en-US': 'Skills and tools' },
  files: { 'zh-CN': '文件', 'en-US': 'Files' },
  app: { 'zh-CN': '智枢助手', 'en-US': 'Zhishu Assistant' },
  'web-search': { 'zh-CN': '联网搜索', 'en-US': 'Web search' },
  web_search: { 'zh-CN': '联网搜索', 'en-US': 'Web search' },
  'image-generation': { 'zh-CN': '画图', 'en-US': 'Image generation' },
  image_generation: { 'zh-CN': '画图', 'en-US': 'Image generation' },
  'gen-ui': { 'zh-CN': '互动界面', 'en-US': 'Interactive UI' },
  gen_ui: { 'zh-CN': '互动界面', 'en-US': 'Interactive UI' }
}

/** An MCP server's identity name as the UI shows it in the current language; other servers and builds keep `name`. */
export function mcpServerDisplayName(name: string): string {
  return (isZhishuManaged() && ZHISHU_MCP_SERVER_DISPLAY_NAMES[name]?.[toZhishuLanguage(i18n.language)]) || name
}

/** A skill name the model passed as the UI shows it in the current language. */
export function skillDisplayName(name: string): string {
  return zhishuSkillDisplayName(name, i18n.language)
}
