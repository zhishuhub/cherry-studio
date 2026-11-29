import type { UnifiedPreferenceType } from '@shared/data/preference/preferenceTypes'
import { ZHISHU_PROVIDER_ID } from '@shared/data/presets/zhishu'
import type { Model } from '@shared/data/types/model'
import { isNonChatModel } from '@shared/utils/model'

/** Current values of the three default-model preferences (unique model ids, or null when unset). */
export type DefaultModelPreferences = {
  chat: string | null
  quick: string | null
  translate: string | null
}

/** The site's recommended model when it is an enabled chat model here, otherwise the first one. */
export function pickDefaultModel(models: readonly Model[], recommended: string): Model | undefined {
  const chatModels = models.filter((model) => model.isEnabled && !isNonChatModel(model))
  const recommendedId = `${ZHISHU_PROVIDER_ID}::${recommended}`
  return chatModels.find((model) => model.apiModelId === recommended || model.id === recommendedId) ?? chatModels[0]
}

/**
 * Default-model preferences to rewrite after signing in: the ones that are unset or point at a
 * model this account does not have (for example the upstream free model). Ones the user already
 * set to a model of this account are kept.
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
  if (!keep(current.quick)) updates['feature.quick_assistant.model_id'] = chosen.id
  if (!keep(current.translate)) updates['feature.translate.model_id'] = chosen.id
  return updates
}
