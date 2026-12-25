import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import { usePreference } from '@data/hooks/usePreference'
import type { ModelSelectorPresentation } from '@renderer/components/ModelSelector'
import CustomTag from '@renderer/components/tags/CustomTag'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import { type Model, parseUniqueModelId } from '@shared/data/types/model'

// The same families as the quick assistant's default (`pickQuickModel` in zhishuDefaults), matched as whole id words.
const CHEAPER_FAMILY = /(?:^|[^a-z0-9])(?:flash|mini|haiku|lite)(?![a-z0-9])/i

export type ZhishuModelMark = 'recommended' | 'cheaper'

/**
 * Which of the account's models gets a mark in the pickers: the default one, and the quick assistant's one as long as
 * it is of a cheaper family; the user may have set the quick assistant to any model.
 */
export function zhishuModelMark(
  model: Pick<Model, 'id' | 'apiModelId'>,
  defaultModelId: string | null,
  quickModelId: string | null
): ZhishuModelMark | undefined {
  if (model.id === defaultModelId) return 'recommended'
  if (model.id !== quickModelId) return undefined
  return CHEAPER_FAMILY.test(model.apiModelId ?? parseUniqueModelId(model.id).modelId) ? 'cheaper' : undefined
}

/** Zhishu build: the marked models come first in the list with a word on why, so nobody has to know the names. */
export function useZhishuModelMark(): (
  model: Model
) => Pick<ModelSelectorPresentation, 'badge' | 'priority'> | undefined {
  const { t } = useTranslation()
  const [defaultModelId] = usePreference('chat.default_model_id')
  const [quickModelId] = usePreference('feature.quick_assistant.model_id')

  return useCallback(
    (model: Model) => {
      const mark = isZhishuManaged() ? zhishuModelMark(model, defaultModelId, quickModelId) : undefined
      if (!mark) return undefined
      return mark === 'recommended'
        ? {
            badge: (
              <CustomTag size={9} color="#d48806" tooltip={t('zhishu.models.recommended_hint')} className="h-full">
                {t('zhishu.models.recommended')}
              </CustomTag>
            ),
            priority: -2
          }
        : {
            badge: (
              <CustomTag size={9} color="#7cb305" tooltip={t('zhishu.models.cheaper_hint')} className="h-full">
                {t('zhishu.models.cheaper')}
              </CustomTag>
            ),
            priority: -1
          }
    },
    [defaultModelId, quickModelId, t]
  )
}
