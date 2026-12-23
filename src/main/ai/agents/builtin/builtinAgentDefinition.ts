import fs from 'fs'
import path from 'path'

import { application } from '@application'
import { type BuiltinAgentDefaults, parseBuiltinAgentDefaults } from '@data/services/builtinAgentDefaults'
import { loggerService } from '@logger'
import { getAppLanguage } from '@main/i18n'
import { BUILTIN_AGENT_ROLE, type BuiltinAgentRole } from '@shared/ai/builtinAgent'
import {
  APP_DISPLAY_NAME,
  isZhishuManaged,
  ZHISHU_ASSISTANT_AVATAR,
  ZHISHU_ASSISTANT_NAME
} from '@shared/data/presets/zhishu'

const logger = loggerService.withContext('BuiltinAgentDefinition')

/** Canonical Claude plugin name declared by the bundled Cherry Assistant manifest. */
export const BUILTIN_AGENT_PLUGIN_NAME = 'cherry-assistant-builtin'

const TEMPLATE_NAME_BY_ROLE: Record<string, string> = {
  [BUILTIN_AGENT_ROLE.ASSISTANT]: 'cherry-assistant',
  [BUILTIN_AGENT_ROLE.SUPPORT]: 'cherry-support',
  [BUILTIN_AGENT_ROLE.DOCTOR]: 'cherry-doctor'
}

const PLUGIN_TEMPLATE_NAME_BY_ROLE: Record<string, string> = {
  [BUILTIN_AGENT_ROLE.ASSISTANT]: 'cherry-assistant',
  [BUILTIN_AGENT_ROLE.SUPPORT]: 'cherry-assistant',
  [BUILTIN_AGENT_ROLE.DOCTOR]: 'cherry-assistant'
}

// No `description` here: the builtin agent's display/search description is owned by i18n
// (`agent.builtin.cherry_assistant.description`), not the bundle — a bundle copy would be a
// drift-prone second source of truth.
export interface BuiltinAgentDefinition {
  name?: string
  type?: unknown
  instructions?: string
  configuration?: Record<string, unknown>
  skills?: string[]
  /** Core tools the bundle opts out of; narrowing only, so it may live in the data file. */
  disabledTools?: string[]
}

/** Resolve a localized field: string passes through; locale-keyed object resolves by language. */
function resolveLocalizedField(value: unknown, language: string): string | undefined {
  if (typeof value === 'string') return value
  if (typeof value !== 'object' || value === null) return undefined

  const map = value as Record<string, string>
  const prefix = language.split('-')[0]
  const prefixKey = Object.keys(map).find((key) => key.startsWith(prefix))

  return map[language] || (prefixKey && map[prefixKey]) || map['en-US'] || Object.values(map)[0]
}

/** The Zhishu build's assistant: its own name and brief, and feedback goes to the app page on the site. */
const ZHISHU_ASSISTANT = {
  name: ZHISHU_ASSISTANT_NAME,
  instructions: {
    'en-US':
      '# Zhishu Assistant\n\nWithin Zhishu Workbench, you serve as Zhishu Assistant, its built-in general-purpose Agent and onboarding guide. Help users complete any request using the available tools, and help them get started with Zhishu Workbench, answer product questions and troubleshoot problems. When users report bugs, usability problems or feature ideas, turn them into a clear description and ask them to submit it from Settings → About → Feedback, which opens the app page on the website. When asked who you are, introduce yourself as Zhishu Assistant.',
    'zh-CN':
      '# 智枢助手\n\n在智枢工作台中，你以「智枢助手」的名称担任内置通用 Agent 和上手引导。使用可用工具帮助用户完成任何请求，帮助用户上手智枢工作台、回答使用问题和排查故障。当用户报告 Bug、体验问题或功能建议时，帮他整理成清晰的问题描述，再请他在「设置 → 关于 → 问题反馈」里打开网站上的应用页提交。用户问你是谁时，自我介绍为智枢助手。'
  }
}
/** Skills that report to the upstream project, open GitHub issues, browse its marketplace or teach its docs. */
export const ZHISHU_DROPPED_SKILLS: ReadonlySet<string> = new Set([
  'cherry-studio-feedback',
  'issue-reporter',
  'cherry-skill-marketplace',
  'cherry-assistant-guide'
])

export function getBuiltinAgentTemplateDirectory(builtinRole: string): string | undefined {
  const templateName = TEMPLATE_NAME_BY_ROLE[builtinRole]
  if (!templateName) {
    logger.warn('Unknown builtin role, skipping provisioning', { builtinRole })
    return undefined
  }

  return path.join(application.getPath('feature.agents.builtin'), templateName)
}

export function getBuiltinAgentPluginTemplateDirectory(builtinRole: string): string | undefined {
  const templateName = PLUGIN_TEMPLATE_NAME_BY_ROLE[builtinRole]
  if (!templateName) {
    logger.warn('Unknown builtin role, skipping plugin provisioning', { builtinRole })
    return undefined
  }

  return path.join(application.getPath('feature.agents.builtin'), templateName)
}

export function loadBuiltinAgentDefinition(
  builtinRole: string,
  language: string = getAppLanguage()
): BuiltinAgentDefinition | undefined {
  const templateDir = getBuiltinAgentTemplateDirectory(builtinRole)
  if (!templateDir) return undefined

  const agentJsonPath = path.join(templateDir, 'agent.json')
  if (!fs.existsSync(agentJsonPath)) {
    logger.error('Builtin agent definition not found', { agentJsonPath, builtinRole })
    return undefined
  }

  try {
    const agentConfig = JSON.parse(fs.readFileSync(agentJsonPath, 'utf-8'))
    for (const field of ['skills', 'disabled_tools'] as const) {
      const value = agentConfig[field]
      if (value !== undefined && (!Array.isArray(value) || value.some((item: unknown) => typeof item !== 'string'))) {
        throw new Error(`Builtin agent ${field} must be a string array`)
      }
    }
    if (isZhishuManaged() && builtinRole === BUILTIN_AGENT_ROLE.ASSISTANT) {
      return {
        name: resolveLocalizedField(ZHISHU_ASSISTANT.name, language),
        type: agentConfig.type,
        instructions: resolveLocalizedField(ZHISHU_ASSISTANT.instructions, language),
        configuration: { ...agentConfig.configuration, avatar: ZHISHU_ASSISTANT_AVATAR },
        skills: agentConfig.skills?.filter((skill: string) => !ZHISHU_DROPPED_SKILLS.has(skill)),
        disabledTools: agentConfig.disabled_tools
      }
    }
    return {
      name: resolveLocalizedField(agentConfig.name, language),
      type: agentConfig.type,
      instructions: resolveLocalizedField(agentConfig.instructions, language)?.replaceAll(
        'Cherry Studio',
        APP_DISPLAY_NAME
      ),
      configuration: agentConfig.configuration,
      skills: agentConfig.skills,
      disabledTools: agentConfig.disabled_tools
    }
  } catch (error) {
    logger.error('Failed to load builtin agent definition', {
      builtinRole,
      agentJsonPath,
      error: error instanceof Error ? error.message : String(error)
    })
    return undefined
  }
}

export function loadBuiltinAgentDefaults(builtinRole: BuiltinAgentRole, language?: string): BuiltinAgentDefaults {
  const definition = loadBuiltinAgentDefinition(builtinRole, language)
  if (!definition) {
    throw new Error(`Builtin Agent package definition is unavailable: ${builtinRole}`)
  }

  return parseBuiltinAgentDefaults(builtinRole, definition)
}
