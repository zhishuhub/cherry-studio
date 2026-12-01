import { ContentBlockSchema } from '@modelcontextprotocol/core'
import type * as z from 'zod'

import { isZhishuManaged, toZhishuLanguage } from '@shared/data/presets/zhishu'
import { type Assistant, DEFAULT_MCP_MODE, type McpMode } from '@shared/data/types/assistant'
import type { McpServer } from '@shared/data/types/mcpServer'

type ContentBlock = z.infer<typeof ContentBlockSchema>

export const BuiltinMcpServerNames = {
  flomo: '@cherry/flomo',
  qveris: '@cherry/qveris',
  mcpAutoInstall: '@cherry/mcp-auto-install',
  memory: '@cherry/memory',
  sequentialThinking: '@cherry/sequentialthinking',
  braveSearch: '@cherry/brave-search',
  fetch: '@cherry/fetch',
  filesystem: '@cherry/filesystem',
  difyKnowledge: '@cherry/dify-knowledge',
  python: '@cherry/python',
  didiMcp: '@cherry/didi-mcp',
  browser: '@cherry/browser',
  nowledgeMem: '@cherry/nowledge-mem',
  hub: '@cherry/hub'
} as const

export type BuiltinMcpServerName = (typeof BuiltinMcpServerNames)[keyof typeof BuiltinMcpServerNames]

export const BuiltinMcpServerNamesArray = Object.values(BuiltinMcpServerNames)

export const isBuiltinMcpServerName = (name: string): name is BuiltinMcpServerName => {
  return BuiltinMcpServerNamesArray.some((n) => n === name)
}

export type BuiltinMcpServer = McpServer & {
  type: 'inMemory' | 'stdio'
  name: BuiltinMcpServerName
}

export const isInMemoryBuiltinMcpServer = (server: McpServer): server is BuiltinMcpServer & { type: 'inMemory' } => {
  return server.type === 'inMemory' && isBuiltinMcpServerName(server.name)
}

/** `settings.mcpMode` if set; else the shared default ('manual' — only linked
 *  servers; with zero links that resolves to no tools, same as 'disabled'). */
export function getEffectiveMcpMode(assistant: Pick<Assistant, 'settings'>): McpMode {
  return assistant.settings?.mcpMode ?? DEFAULT_MCP_MODE
}

export const isBrowserMcpServer = (server: Pick<McpServer, 'type' | 'name'>): boolean =>
  server.type === 'inMemory' && server.name === BuiltinMcpServerNames.browser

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
  computer: { 'zh-CN': '操作电脑', 'en-US': 'Computer' },
  automation: { 'zh-CN': '自动操作', 'en-US': 'Automation' },
  'agent-memory': { 'zh-CN': '记忆', 'en-US': 'Memory' },
  skills: { 'zh-CN': '技能', 'en-US': 'Skills' },
  'mcp-manager': { 'zh-CN': 'MCP 管理', 'en-US': 'MCP manager' },
  assistant: { 'zh-CN': '智枢助手', 'en-US': 'Zhishu Assistant' },
  'assistant-files': { 'zh-CN': '文件', 'en-US': 'Files' },
  doctor: { 'zh-CN': '诊断', 'en-US': 'Diagnostics' }
}

/** A bundled MCP server's name as the Zhishu build shows it; other servers and builds show `name` as is. */
export function getMcpServerDisplayName(name: string, language: string): string {
  return (isZhishuManaged() && ZHISHU_MCP_SERVER_DISPLAY_NAMES[name]?.[toZhishuLanguage(language)]) || name
}

/**
 * Spec-aligned guard for a single MCP `CallToolResult` content block
 * (text / image / audio / resource_link / embedded resource).
 */
export const isMcpContentBlock = (value: unknown): value is ContentBlock => {
  return ContentBlockSchema.safeParse(value).success
}
