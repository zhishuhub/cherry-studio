import type { ErrorCategory } from '@renderer/utils/errorClassifier'
import { ZHISHU_DISK_FULL_ERROR_KEY } from '@renderer/utils/zhishuError'
import { ZHISHU_MODEL_BUSY_ERROR_KEY, ZHISHU_SPEND_LIMIT_ERROR_KEY } from '@shared/utils/zhishuSiteError'

import type { MessageListItem } from '../types'

/**
 * `retry` answers the question again; `resume` asks to go on from what is already done; `finish` asks for the rest of
 * an answer cut off by the length limit; `compact` makes room in a task before going on.
 */
export type ZhishuErrorAction =
  | 'retry'
  | 'resume'
  | 'finish'
  | 'compact'
  | 'switch_model'
  | 'raise_limit'
  | 'free_disk_space'

/** Buttons on one error card, the card's own (top up, settings) included. */
const MAX_BUTTONS = 2

// Asking the same model again fails the same way.
const NEEDS_ANOTHER_MODEL: ReadonlySet<ErrorCategory> = new Set([
  'model',
  'deprecated',
  'region',
  'permission',
  'bad_request',
  'ocr',
  'prefill_memory'
])
const ANOTHER_MODEL_MAY_HELP: ReadonlySet<ErrorCategory> = new Set([
  'server',
  'stream',
  'rate_limit',
  'parse',
  'unknown'
])
// Only the user can solve these: sign in again, reword the message, send less.
const NOTHING_TO_CLICK: ReadonlySet<ErrorCategory> = new Set(['auth', 'content', 'payload'])

interface RecoveryInput {
  category: ErrorCategory
  /** The key of the card's heading. */
  headingKey: string
  /** The app's own key for the failure (`error.i18nKey`), when it has one. */
  appErrorKey?: string
  isAgent: boolean
  /** The user has opened the model picker from this card, so trying again now means trying the new model. */
  pickedModel: boolean
  /** A button the card shows by itself. */
  hasOwnButton: boolean
}

/** The ways on an error card offers, most useful first; which of them the conversation supports is up to the caller. */
export function zhishuErrorActions(input: RecoveryInput): ZhishuErrorAction[] {
  return allActions(input).slice(0, input.hasOwnButton ? MAX_BUTTONS - 1 : MAX_BUTTONS)
}

function allActions({ category, headingKey, appErrorKey, isAgent, pickedModel }: RecoveryInput): ZhishuErrorAction[] {
  const again = isAgent ? 'resume' : 'retry'
  if (appErrorKey === 'output_token_limit_reached') return [isAgent ? 'resume' : 'finish']
  if (appErrorKey === 'tool_call_limit_reached') return ['resume']
  if (headingKey === ZHISHU_SPEND_LIMIT_ERROR_KEY) return ['raise_limit', again]
  if (headingKey === ZHISHU_DISK_FULL_ERROR_KEY) return ['free_disk_space', again]
  if (headingKey === ZHISHU_MODEL_BUSY_ERROR_KEY) return [again, 'switch_model']
  // The site's other refusals (account disabled, network not allowed) are settled with an administrator.
  if (headingKey.startsWith('zhishu.') || NOTHING_TO_CLICK.has(category)) return []
  if (category === 'context_length') return isAgent ? ['compact'] : []
  if (NEEDS_ANOTHER_MODEL.has(category)) return pickedModel ? [again, 'switch_model'] : ['switch_model']
  return ANOTHER_MODEL_MAY_HELP.has(category) ? [again, 'switch_model'] : [again]
}

const STATUS_CATEGORIES: Partial<Record<number, ErrorCategory>> = {
  400: 'bad_request',
  401: 'auth',
  402: 'quota',
  403: 'permission',
  404: 'model',
  413: 'payload',
  429: 'rate_limit'
}

/**
 * Whether the advice for an HTTP status belongs under a heading of this category. The site answers an empty balance
 * with 403, for one, and "this model isn't open to you" under "top up" would send the user the wrong way.
 */
export function httpAdviceFits(status: number, category: ErrorCategory): boolean {
  return (status >= 500 ? 'server' : STATUS_CATEGORIES[status]) === category
}

const sourceId = (message: MessageListItem) => message.sourceMessageId ?? message.id

/** The conversation stopped at this reply. Several models answering side by side all count. */
export function isLatestReply(messages: readonly MessageListItem[], message: MessageListItem): boolean {
  const last = messages.findLast((item) => item.presentation !== 'marker')
  if (last?.role !== 'assistant') return false
  return sourceId(last) === sourceId(message) || (!!message.parentId && last.parentId === message.parentId)
}

/** Other replies stand next to this one, so only this one may answer again. */
export function hasReplyBeside(messages: readonly MessageListItem[], message: MessageListItem): boolean {
  return (
    !!message.parentId &&
    messages.some((item) => item.role === 'assistant' && item.id !== message.id && item.parentId === message.parentId)
  )
}
