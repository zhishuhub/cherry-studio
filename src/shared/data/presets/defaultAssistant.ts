import { DEFAULT_ASSISTANT_SETTINGS } from '@shared/data/types/assistant'

import { CHERRYAI_DEFAULT_UNIQUE_MODEL_ID } from './cherryai'
import { isZhishuManaged } from './zhishu'

export const DEFAULT_ASSISTANT_NAME = 'Cherie' as const
export const DEFAULT_ASSISTANT_EMOJI = 'cherry-ip:sprout' as const
export const DEFAULT_ASSISTANT_PROMPT = '' as const

export function getDefaultAssistantNameForLocale(locale?: string | null): string {
  const zh = locale?.toLowerCase().startsWith('zh')
  if (isZhishuManaged()) return zh ? '默认助手' : 'Default Assistant'
  return zh ? 'Cherry 助手' : DEFAULT_ASSISTANT_NAME
}

export const DEFAULT_ASSISTANT_SEED = {
  name: DEFAULT_ASSISTANT_NAME,
  emoji: DEFAULT_ASSISTANT_EMOJI,
  prompt: DEFAULT_ASSISTANT_PROMPT,
  description: '',
  modelId: CHERRYAI_DEFAULT_UNIQUE_MODEL_ID,
  settings: DEFAULT_ASSISTANT_SETTINGS
} as const
