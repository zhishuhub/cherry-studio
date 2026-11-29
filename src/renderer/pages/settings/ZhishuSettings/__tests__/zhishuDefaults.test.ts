import { describe, expect, it } from 'vitest'

import type { Model } from '@shared/data/types/model'

import { pickDefaultModel, planDefaultModelUpdates } from '../zhishuDefaults'

function zhishuModel(apiModelId: string, overrides: Partial<Model> = {}): Model {
  return {
    id: `zhishu::${apiModelId}`,
    providerId: 'zhishu',
    apiModelId,
    name: apiModelId,
    isEnabled: true,
    capabilities: [],
    endpointTypes: ['openai-chat-completions'],
    ...overrides
  } as Model
}

const chat = zhishuModel('gpt-5.5')
const claude = zhishuModel('claude-sonnet-5')
const embedding = zhishuModel('text-embedding-4', { capabilities: ['embedding'] })

describe('pickDefaultModel', () => {
  it('uses the model the site recommends', () => {
    expect(pickDefaultModel([chat, claude], 'claude-sonnet-5')).toBe(claude)
  })

  it('falls back to the first chat model when the recommendation is missing, disabled or not a chat model', () => {
    expect(pickDefaultModel([embedding, chat, claude], '')).toBe(chat)
    expect(pickDefaultModel([embedding, chat], 'text-embedding-4')).toBe(chat)
    expect(pickDefaultModel([zhishuModel('claude-sonnet-5', { isEnabled: false }), chat], 'claude-sonnet-5')).toBe(chat)
  })

  it('has nothing to pick when the account has no chat model', () => {
    expect(pickDefaultModel([embedding], 'gpt-5.5')).toBeUndefined()
  })
})

describe('planDefaultModelUpdates', () => {
  it('moves defaults that are unset or point at the upstream free model to the chosen model', () => {
    const updates = planDefaultModelUpdates(
      [chat, claude],
      { chat: 'cherryai::qwen', quick: null, translate: 'cherryai::qwen' },
      chat
    )
    expect(updates).toEqual({
      'chat.default_model_id': chat.id,
      'feature.quick_assistant.model_id': chat.id,
      'feature.translate.model_id': chat.id
    })
  })

  it('keeps defaults the user already set to a model of this account', () => {
    const updates = planDefaultModelUpdates(
      [chat, claude],
      { chat: claude.id, quick: claude.id, translate: null },
      chat
    )
    expect(updates).toEqual({ 'feature.translate.model_id': chat.id })
  })
})
