import { parse as parseToml } from 'smol-toml'

import type { CreateMcpServerDto } from '@shared/data/api/schemas/mcpServers'
import type { ZhishuSkillCard, ZhishuSkillInput } from '@shared/ipc/schemas/zhishu'

const TOKEN_PATTERN = /__[A-Z0-9_]+__/g
/** Free-text holes such as `<我的桌面完整路径>` that only a person or an agent can fill. */
const FREE_TEXT_HOLE = /<[^<>\s][^<>]*>/
const LOCAL_URL = /^https?:\/\/(127\.0\.0\.1|localhost)[:/]/
/** Codex server keys this app can carry over; anything else (auth from env vars, cwd…) is left to an agent. */
const SUPPORTED_SERVER_KEYS = new Set([
  'command',
  'args',
  'env',
  'url',
  'http_headers',
  'tool_timeout_sec',
  'startup_timeout_sec'
])

type TomlServer = Record<string, unknown>

/**
 * The MCP server of an MCP card: the site's structured `desktop_install.mcp`, else (sites that predate it) the
 * indented `[mcp_servers.<name>]` TOML block every install text carries. Servers that need a local program or a
 * free-text value are left to an agent.
 */
export function mcpServerTemplate(card: ZhishuSkillCard): CreateMcpServerDto | null {
  if (card.kind !== 'mcp') return null
  const now = Date.now()
  const base: CreateMcpServerDto = {
    name: card.configuration_name,
    description: card.summary,
    reference: card.repo_url,
    installSource: 'manual',
    isTrusted: true,
    trustedAt: now,
    installedAt: now,
    isActive: true
  }
  const mcp = card.desktop_install?.mcp
  if (mcp) {
    const timeout = mcp.timeout_sec ? { timeout: mcp.timeout_sec } : {}
    return mcp.type === 'stdio'
      ? { ...base, ...timeout, type: 'stdio', command: mcp.command ?? '', args: mcp.args ?? [], env: mcp.env ?? {} }
      : { ...base, ...timeout, type: 'streamableHttp', baseUrl: mcp.url ?? '', headers: mcp.headers ?? {} }
  }
  return parseMcpBlock(card, base)
}

function parseMcpBlock(card: ZhishuSkillCard, base: CreateMcpServerDto): CreateMcpServerDto | null {
  const lines = card.install_prompt.split('\n')
  const start = lines.findIndex((line) => /^\s+\[mcp_servers\./.test(line))
  if (start < 0) return null
  const block: string[] = []
  for (const line of lines.slice(start)) {
    if (line.trim() && !/^\s/.test(line)) break
    block.push(line)
  }
  let server: TomlServer | undefined
  try {
    const servers = (parseToml(block.join('\n')).mcp_servers ?? {}) as Record<string, TomlServer>
    server = servers[card.configuration_name] ?? Object.values(servers)[0]
  } catch {
    return null
  }
  if (!server || FREE_TEXT_HOLE.test(JSON.stringify(server))) return null
  if (Object.keys(server).some((key) => !SUPPORTED_SERVER_KEYS.has(key))) return null

  const timeout = typeof server.tool_timeout_sec === 'number' ? { timeout: server.tool_timeout_sec } : {}
  if (typeof server.command === 'string') {
    const env = record(server.env)
    return { ...base, ...timeout, type: 'stdio', command: server.command, args: strings(server.args), env }
  }
  if (typeof server.url === 'string' && !LOCAL_URL.test(server.url)) {
    return { ...base, ...timeout, type: 'streamableHttp', baseUrl: server.url, headers: record(server.http_headers) }
  }
  return null
}

/**
 * The server with the user's values in place; entries left empty are dropped. A card's fallback text is an
 * instruction for an agent, so it never goes into the config.
 */
export function buildMcpServer(template: CreateMcpServerDto, values: Record<string, string>): CreateMcpServerDto {
  const fill = (text: string) => text.replace(TOKEN_PATTERN, (token) => values[token]?.trim() ?? '')
  const fillRecord = (entries?: Record<string, string>) => {
    if (!entries) return undefined
    const filled: Record<string, string> = {}
    for (const [key, value] of Object.entries(entries)) {
      const text = fill(value)
      if (text) filled[key] = text
    }
    return filled
  }
  return {
    ...template,
    args: template.args?.map(fill).filter(Boolean),
    env: fillRecord(template.env),
    headers: fillRecord(template.headers),
    baseUrl: template.baseUrl && fill(template.baseUrl)
  }
}

/** The install prompt with the user's values in place, else the card's fallback text for the agent. */
export function fillInputs(text: string, inputs: readonly ZhishuSkillInput[], values: Record<string, string>): string {
  return text.replace(TOKEN_PATTERN, (token) => {
    const input = inputs.find((item) => item.token === token)
    return values[token]?.trim() || input?.empty_fallback || token
  })
}

/** Labels of required values the user has not filled in. */
export function missingInputs(inputs: readonly ZhishuSkillInput[], values: Record<string, string>): string[] {
  return inputs
    .filter((input) => input.required && !input.empty_fallback && !values[input.token]?.trim())
    .map((input) => input.label)
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function record(value: unknown): Record<string, string> {
  const entries: Record<string, string> = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return entries
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string') entries[key] = item
  }
  return entries
}
