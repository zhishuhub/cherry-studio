import { describe, expect, it } from 'vitest'

import type { Model } from '@shared/data/types/model'

import {
  defaultCapabilities,
  findRetiredModels,
  needsPaintingDefault,
  needsSiteModel,
  pickDefaultModel,
  planDefaultModelUpdates
} from '../zhishuDefaults'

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
const flash = zhishuModel('gemini-3-flash')
const embedding = zhishuModel('text-embedding-4', { capabilities: ['embedding'] })
const unset = { chat: null, quick: null, translate: null }

describe('defaultCapabilities', () => {
  it('lets a chat model the catalog does not know call tools, and read images when its family takes them', () => {
    expect(defaultCapabilities(zhishuModel('deepseek-v4'))).toEqual(['function-call'])
    expect(defaultCapabilities(zhishuModel('claude-opus-6'))).toEqual(['function-call', 'image-recognition'])
  })

  it('leaves catalog models, models that already have capabilities and models that do not chat alone', () => {
    expect(defaultCapabilities(zhishuModel('gpt-5.5', { presetModelId: 'gpt-5.5' }))).toBeUndefined()
    expect(defaultCapabilities(embedding)).toBeUndefined()
    expect(defaultCapabilities(zhishuModel('text-embedding-v5'))).toBeUndefined()
    expect(defaultCapabilities(zhishuModel('gpt-image-2'))).toBeUndefined()
    expect(defaultCapabilities(zhishuModel('tts-2-hd'))).toBeUndefined()
    expect(defaultCapabilities(zhishuModel('sora-3', { endpointTypes: ['openai-video-generation'] }))).toBeUndefined()
  })
})

describe('findRetiredModels', () => {
  const gemini = zhishuModel('gemini-3-pro')

  it('reports the models the site stopped listing', () => {
    expect(findRetiredModels([chat, claude, gemini], new Set([chat.id, gemini.id]))).toEqual([claude.id])
  })

  it('reports none when the site lists no model or drops more than half of them at once', () => {
    expect(findRetiredModels([chat, claude, gemini], new Set())).toEqual([])
    expect(findRetiredModels([chat, claude, gemini], new Set([chat.id, 'zhishu::gpt-6']))).toEqual([])
  })

  it('takes the list as it is after another account signed in, whose site may sell other models', () => {
    const other = new Set([chat.id, 'zhishu::gpt-6'])
    expect(findRetiredModels([chat, claude, gemini], other, true)).toEqual([claude.id, gemini.id])
    expect(findRetiredModels([chat, claude, gemini], new Set(), true)).toEqual([])
  })
})

describe('pickDefaultModel', () => {
  it('uses the model the site recommends', () => {
    expect(pickDefaultModel([chat, claude], 'claude-sonnet-5')).toBe(claude)
  })

  it('falls back to the first chat model when the recommendation is missing, disabled or not a chat model', () => {
    expect(pickDefaultModel([embedding, chat, claude], '')).toBe(chat)
    expect(pickDefaultModel([embedding, chat], 'text-embedding-4')).toBe(chat)
    expect(pickDefaultModel([zhishuModel('claude-sonnet-5', { isEnabled: false }), chat], 'claude-sonnet-5')).toBe(chat)
    expect(pickDefaultModel([zhishuModel('text-embedding-v5'), chat], '')).toBe(chat)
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
      [chat, claude, flash],
      { chat: claude.id, quick: claude.id, translate: null },
      chat
    )
    expect(updates).toEqual({ 'feature.translate.model_id': chat.id })
  })

  it('moves defaults off a model the site retired, though its row is still here', () => {
    const local = [chat, claude, flash]
    const retired = new Set(findRetiredModels(local, new Set([chat.id, flash.id])))
    const offered = local.filter((model) => !retired.has(model.id))
    const updates = planDefaultModelUpdates(offered, { chat: claude.id, quick: flash.id, translate: claude.id }, chat)
    expect(updates).toEqual({ 'chat.default_model_id': chat.id, 'feature.translate.model_id': chat.id })
  })

  it('gives the quick assistant a cheaper model of the account when there is one', () => {
    const updates = planDefaultModelUpdates([chat, zhishuModel('gemini-3-pro'), flash], unset, chat)
    expect(updates).toEqual({
      'chat.default_model_id': chat.id,
      'feature.quick_assistant.model_id': flash.id,
      'feature.translate.model_id': chat.id
    })
  })

  it('does not take a "gemini" model for a mini one', () => {
    const updates = planDefaultModelUpdates([chat, zhishuModel('gemini-3-pro')], unset, chat)
    expect(updates['feature.quick_assistant.model_id']).toBe(chat.id)
  })
})

describe('needsPaintingDefault', () => {
  it('replaces an unset painting default or one of another provider, and keeps one of this account', () => {
    expect(needsPaintingDefault(null)).toBe(true)
    expect(needsPaintingDefault('cherryai::qwen-image')).toBe(true)
    expect(needsPaintingDefault('zhishu::gpt-image-2')).toBe(false)
  })
})

describe('needsSiteModel', () => {
  it('moves an assistant with no model or one of a hidden provider, and keeps one on a model of this account', () => {
    expect(needsSiteModel(null)).toBe(true)
    expect(needsSiteModel('cherryai::qwen')).toBe(true)
    expect(needsSiteModel('ollama::llama3')).toBe(true)
    expect(needsSiteModel('zhishu::gpt-5.5')).toBe(false)
  })
})
