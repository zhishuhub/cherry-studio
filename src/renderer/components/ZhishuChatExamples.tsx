import { useTranslation } from 'react-i18next'

import { usePreference } from '@data/hooks/usePreference'
import { requestComposerPrefill } from '@renderer/components/composer/variants/shared/useComposerPrefill'
import { openRoute } from '@renderer/services/mainWindowNavigation'
import type { Assistant } from '@shared/data/types/assistant'

import { ZhishuExampleCards } from './ZhishuExampleCards'
import { zhishuChatExamples } from './zhishuExamples'

type ZhishuChatExamplesProps = {
  topicId: string
  /** The assistant the chat belongs to; `assistant` is absent until it has loaded. */
  assistantId?: string
  assistant?: Assistant
}

/** Zhishu build: what to ask on an empty chat. An assistant with instructions of its own has its own purpose. */
export default function ZhishuChatExamples({ topicId, assistantId, assistant }: ZhishuChatExamplesProps) {
  const { t } = useTranslation()
  // Unset on a site without an image model; the assistant then has nothing to draw with, whatever its switch says.
  const [paintingModelId] = usePreference('feature.paintings.default_model_id')
  if (assistantId && assistant?.id !== assistantId) return null
  if (assistant?.prompt.trim()) return null

  return (
    <ZhishuExampleCards
      cards={zhishuChatExamples(assistant?.settings.enableGenerateImage === true && Boolean(paintingModelId))}
      onPick={(card) => requestComposerPrefill(topicId, t(card.prompt))}
      footer={
        <button
          type="button"
          onClick={() => openRoute('/app/agents')}
          className="rounded-sm transition-colors hover:text-foreground">
          {t('zhishu.examples.chat.to_agent')}
        </button>
      }
    />
  )
}
