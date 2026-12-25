import { describe, expect, it } from 'vitest'

import type { MessageListItem } from '../../types'
import { hasReplyBeside, isLatestReply, zhishuErrorActions } from '../zhishuErrorRecovery'

const base = { appErrorKey: undefined, isAgent: false, pickedModel: false, hasOwnButton: false }
const heading = (category: string) => `error.diagnosis.${category}`

describe('zhishuErrorActions', () => {
  it.each(['server', 'stream', 'rate_limit', 'parse', 'unknown'] as const)(
    'offers another try first and another model second for %s',
    (category) => {
      const input = { ...base, category, headingKey: heading(category) }
      expect(zhishuErrorActions(input)).toEqual(['retry', 'switch_model'])
      expect(zhishuErrorActions({ ...input, isAgent: true })).toEqual(['resume', 'switch_model'])
    }
  )

  it('does not suggest another model when the network is the problem', () => {
    expect(zhishuErrorActions({ ...base, category: 'network', headingKey: heading('network') })).toEqual(['retry'])
  })

  it.each(['model', 'deprecated', 'permission', 'bad_request', 'ocr'] as const)(
    'asks for another model on %s, and offers to try again only once one was picked',
    (category) => {
      const input = { ...base, category, headingKey: heading(category) }
      expect(zhishuErrorActions(input)).toEqual(['switch_model'])
      expect(zhishuErrorActions({ ...input, pickedModel: true })).toEqual(['retry', 'switch_model'])
    }
  )

  it.each(['auth', 'content', 'payload'] as const)('offers nothing to click for %s', (category) => {
    expect(zhishuErrorActions({ ...base, category, headingKey: heading(category) })).toEqual([])
  })

  it('makes room in a task that grew too long, which a chat cannot do', () => {
    const input = { ...base, category: 'context_length', headingKey: heading('context_length') } as const
    expect(zhishuErrorActions({ ...input, isAgent: true })).toEqual(['compact'])
    expect(zhishuErrorActions(input)).toEqual([])
  })

  it('goes on where an answer was cut off instead of starting over', () => {
    const input = { ...base, category: 'unknown', headingKey: heading('unknown') } as const
    expect(zhishuErrorActions({ ...input, appErrorKey: 'output_token_limit_reached' })).toEqual(['finish'])
    expect(zhishuErrorActions({ ...input, appErrorKey: 'tool_call_limit_reached' })).toEqual(['resume'])
  })

  it('keeps to two buttons when the card brings its own', () => {
    const input = { ...base, category: 'unknown', headingKey: heading('unknown'), hasOwnButton: true } as const
    expect(zhishuErrorActions(input)).toEqual(['retry'])
  })

  it('sends a used-up spending limit to the website and a disabled account nowhere', () => {
    const input = { ...base, category: 'permission' } as const
    expect(zhishuErrorActions({ ...input, headingKey: 'zhishu.error.spend_limit' })).toEqual(['raise_limit', 'retry'])
    expect(zhishuErrorActions({ ...input, headingKey: 'zhishu.error.account_disabled' })).toEqual([])
  })

  it('offers another try or another model when the model refused a sign-in that still works', () => {
    expect(zhishuErrorActions({ ...base, category: 'server', headingKey: 'zhishu.error.model_busy' })).toEqual([
      'retry',
      'switch_model'
    ])
  })

  it('leads a full disk to the cleanup', () => {
    expect(
      zhishuErrorActions({ ...base, category: 'unknown', headingKey: 'zhishu.error.disk_full', isAgent: true })
    ).toEqual(['free_disk_space', 'resume'])
  })
})

describe('which reply the buttons belong to', () => {
  const item = (id: string, fields: Partial<MessageListItem> = {}): MessageListItem => ({
    id,
    role: 'assistant',
    topicId: 'topic',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'success',
    ...fields
  })
  const question = item('question', { role: 'user' })

  it('is the last one, a context marker after it aside', () => {
    const failed = item('failed', { parentId: 'question' })
    const marker = item('marker', { role: 'user', presentation: 'marker' })
    expect(isLatestReply([question, failed, marker], failed)).toBe(true)
    expect(isLatestReply([question, failed, item('next', { role: 'user' })], failed)).toBe(false)
  })

  it('is any of several models answering the same question', () => {
    const failed = item('failed', { parentId: 'question' })
    const other = item('other', { parentId: 'question' })
    expect(isLatestReply([question, failed, other], failed)).toBe(true)
    expect(hasReplyBeside([question, failed, other], failed)).toBe(true)
    expect(hasReplyBeside([question, failed], failed)).toBe(false)
  })

  it('takes the rows of one task reply as one', () => {
    const first = item('row-1', { sourceMessageId: 'reply', parentId: null })
    const last = item('row-2', { sourceMessageId: 'reply', parentId: null })
    expect(isLatestReply([question, first, last], first)).toBe(true)
  })
})
