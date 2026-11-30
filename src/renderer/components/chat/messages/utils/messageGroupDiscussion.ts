import { type MessagePartRows, messagePartsAt } from '@renderer/utils/message/messagePartRows'
import { resolveUniqueModelId } from '@renderer/utils/message/modelIdentity'
import { getTextFromParts } from '@renderer/utils/message/partsHelpers'
import type { CherryMessagePart } from '@shared/data/types/message'
import type { UniqueModelId } from '@shared/data/types/model'
import { type ComposerMessageToken, withCherryMeta } from '@shared/data/types/uiParts'

import type { MessageListItem } from '../types'
import { getMessageListItemModelName } from './messageListItem'

/** One model's finished answer in a multi-model group. */
export interface DiscussionAnswer {
  modelId: UniqueModelId
  modelName: string
  text: string
}

/** Wording of a discussion turn, already translated. */
export interface DiscussionTurnCopy {
  /** Opens the hidden context: whose answers follow. */
  intro: string
  /** Heading above one answer. */
  heading: (modelName: string) => string
  /** What the user asks for; the only text shown next to the chip. */
  request: string
  chipLabel: string
  chipDescription: string
}

/**
 * The answers a discussion round starts from: one per model, the reply the user has selected when it is
 * that model's, otherwise the model's newest. Unfinished and empty replies are left out.
 */
export function collectDiscussionAnswers(
  messages: readonly MessageListItem[],
  parts: MessagePartRows | null | undefined,
  selectedMessageId: string
): DiscussionAnswer[] {
  const byModel = new Map<UniqueModelId, { message: MessageListItem; text: string }>()
  for (const message of messages) {
    if (message.role !== 'assistant' || message.status !== 'success') continue
    const modelId = resolveUniqueModelId(message.modelId, message.model ?? message.messageSnapshot?.model)
    const text = getTextFromParts(messagePartsAt(parts, message.id) ?? []).trim()
    if (!modelId || !text) continue
    const current = byModel.get(modelId)
    const keepCurrent =
      current &&
      (current.message.id === selectedMessageId ||
        (message.id !== selectedMessageId && current.message.createdAt >= message.createdAt))
    if (!keepCurrent) byModel.set(modelId, { message, text })
  }
  return [...byModel].map(([modelId, { message, text }]) => ({
    modelId,
    modelName: getMessageListItemModelName(message),
    text
  }))
}

/**
 * The user turn of a discussion round. Every answer goes to the models in full, while the chat shows
 * it as a single chip followed by the request, so the round reads like one short message.
 */
export function buildDiscussionTurnParts(
  answers: readonly DiscussionAnswer[],
  copy: DiscussionTurnCopy
): CherryMessagePart[] {
  const sections = answers.map((answer) => `### ${copy.heading(answer.modelName)}\n\n${answer.text}`)
  const context = `${[copy.intro, ...sections].join('\n\n')}\n\n`
  const part: Extract<CherryMessagePart, { type: 'text' }> = { type: 'text', text: context + copy.request }
  const chip: ComposerMessageToken = {
    id: `discussion:${Date.now()}`,
    kind: 'reference',
    label: copy.chipLabel,
    description: copy.chipDescription,
    index: 0,
    textOffset: 0,
    promptText: context
  }
  return [withCherryMeta(part, { composer: { version: 1, tokens: [chip] } })]
}
