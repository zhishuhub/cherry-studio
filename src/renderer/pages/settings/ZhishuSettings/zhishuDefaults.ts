import type { UnifiedPreferenceType } from '@shared/data/preference/preferenceTypes'
import { ZHISHU_PROVIDER_ID } from '@shared/data/presets/zhishu'
import { type Model, MODEL_CAPABILITY, type ModelCapability, type UniqueModelId } from '@shared/data/types/model'
import { isNonChatModel } from '@shared/utils/model'

/** Current values of the three default-model preferences (unique model ids, or null when unset). */
export type DefaultModelPreferences = {
  chat: string | null
  quick: string | null
  translate: string | null
}

// Ids of models that do not chat or cannot call tools (speech, search, image and video makers), for site models
// listed on a chat endpoint.
const NON_CHAT_ID = /embed|rerank|whisper|tts|speech|transcri|audio|realtime|moderation|search/i
const MEDIA_ID = /image|dall-e|flux|midjourney|stable-diffusion|seedream|video|sora|veo|kling/i
// Families that take images, for site models the bundled catalog does not know yet.
const VISION_ID = /claude|gemini|gpt-(?:4o|4\.1|[5-9])|\bvl\b|vision/i
// Cheaper families for the quick assistant, most preferred first; matched as whole id words ("gemini" is not "mini").
const QUICK_MODEL_FAMILIES = ['flash', 'mini', 'haiku', 'lite']

function isChatModel(model: Model): boolean {
  const id = model.apiModelId ?? model.id
  return !isNonChatModel(model) && !NON_CHAT_ID.test(id) && !MEDIA_ID.test(id)
}

function enabledChatModels(models: readonly Model[]): Model[] {
  return models.filter((model) => model.isEnabled && isChatModel(model))
}

/**
 * Capabilities for a site model the bundled catalog does not know, which would otherwise have none: a chat model
 * gets tool calling (and image input when its family takes images), so tools and web search stay available with it.
 * Undefined for catalog models, models that already have capabilities, and models that do not chat.
 */
export function defaultCapabilities(model: Model): ModelCapability[] | undefined {
  if (model.presetModelId || model.capabilities.length > 0 || !isChatModel(model)) return undefined
  const capabilities: ModelCapability[] = [MODEL_CAPABILITY.FUNCTION_CALL]
  if (VISION_ID.test(model.apiModelId ?? model.id)) capabilities.push(MODEL_CAPABILITY.IMAGE_RECOGNITION)
  return capabilities
}

/**
 * Local models the site no longer lists. None when the site lists nothing or drops more than half of the local
 * models at once: that is more likely a fault on the site, and deleting would unbind assistants and agents for good.
 * After a change of account it is another site's or group's list, so most models may be gone.
 */
export function findRetiredModels(
  local: readonly Model[],
  remoteIds: ReadonlySet<string>,
  accountChanged = false
): UniqueModelId[] {
  const gone = local.filter((model) => !remoteIds.has(model.id)).map((model) => model.id)
  return remoteIds.size === 0 || (!accountChanged && gone.length * 2 > local.length) ? [] : gone
}

/** The site's recommended model when it is an enabled chat model here, otherwise the first one. */
export function pickDefaultModel(models: readonly Model[], recommended: string): Model | undefined {
  const chatModels = enabledChatModels(models)
  const recommendedId = `${ZHISHU_PROVIDER_ID}::${recommended}`
  return chatModels.find((model) => model.apiModelId === recommended || model.id === recommendedId) ?? chatModels[0]
}

function pickQuickModel(models: readonly Model[], fallback: Model): Model {
  const chatModels = enabledChatModels(models)
  for (const family of QUICK_MODEL_FAMILIES) {
    const match = chatModels.find((model) =>
      (model.apiModelId ?? model.id)
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .includes(family)
    )
    if (match) return match
  }
  return fallback
}

/**
 * Default-model preferences to rewrite: the ones that are unset or point at a model not in `models` (for example
 * the upstream free model, or one the site retired). Ones the user already set to one of `models` are kept. The
 * quick assistant goes to a cheaper model of the account when there is one.
 */
export function planDefaultModelUpdates(
  models: readonly Model[],
  current: DefaultModelPreferences,
  chosen: Model
): Partial<UnifiedPreferenceType> {
  const available = new Set<string>(models.map((model) => model.id))
  const keep = (value: string | null) => value !== null && available.has(value)
  const updates: Partial<UnifiedPreferenceType> = {}
  if (!keep(current.chat)) updates['chat.default_model_id'] = chosen.id
  if (!keep(current.quick)) updates['feature.quick_assistant.model_id'] = pickQuickModel(models, chosen).id
  if (!keep(current.translate)) updates['feature.translate.model_id'] = chosen.id
  return updates
}

/** Whether the painting default should take the site's image model: it is unset or belongs to another provider. */
export function needsPaintingDefault(current: string | null): boolean {
  return !current?.startsWith(`${ZHISHU_PROVIDER_ID}::`)
}

/**
 * Whether an assistant cannot chat here as it is: it has no model, or one of a provider this build hides (such as the
 * upstream free model the seeded assistant ships on), so its chats would only ask the user to pick a model.
 */
export function needsSiteModel(modelId: string | null): boolean {
  return !modelId?.startsWith(`${ZHISHU_PROVIDER_ID}::`)
}
