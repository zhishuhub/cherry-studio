import { describe, expect, it } from 'vitest'

import type { CherryMessagePart } from '@shared/data/types/message'
import { readCherryMeta } from '@shared/data/types/uiParts'

import type { MessageListItem } from '../../types'
import { buildDiscussionTurnParts, collectDiscussionAnswers, type DiscussionAnswer } from '../messageGroupDiscussion'

const reply = (
  id: string,
  model: string,
  createdAt: string,
  status: MessageListItem['status'] = 'success'
): MessageListItem => ({
  id,
  role: 'assistant',
  topicId: 'topic',
  createdAt,
  status,
  modelId: `zhishu::${model}`,
  model: { id: model, name: model.toUpperCase(), provider: 'zhishu' }
})

const text = (value: string): CherryMessagePart[] => [{ type: 'text', text: value }]

describe('collectDiscussionAnswers', () => {
  it('keeps one finished answer per model, preferring the selected reply over a newer retry', () => {
    const messages = [
      reply('a1', 'deepseek', '2026-11-30T01:00:00Z'),
      reply('b1', 'claude', '2026-11-30T01:00:00Z'),
      reply('a2', 'deepseek', '2026-11-30T02:00:00Z'),
      reply('b2', 'claude', '2026-11-30T02:00:00Z')
    ]
    const parts = { a1: text('A first'), b1: text('B first'), a2: text('A retry'), b2: text('B retry') }

    expect(collectDiscussionAnswers(messages, parts, 'b1')).toEqual([
      { modelId: 'zhishu::deepseek', modelName: 'DEEPSEEK', text: 'A retry' },
      { modelId: 'zhishu::claude', modelName: 'CLAUDE', text: 'B first' }
    ])
  })

  it('leaves out replies that failed, are still running or have no text', () => {
    const messages = [
      reply('ok', 'deepseek', '2026-11-30T01:00:00Z'),
      reply('failed', 'claude', '2026-11-30T01:00:00Z', 'error'),
      reply('running', 'gemini', '2026-11-30T01:00:00Z', 'pending'),
      reply('empty', 'gpt', '2026-11-30T01:00:00Z')
    ]
    const parts = { ok: text('answer'), failed: text('partial'), running: text('half'), empty: text('  ') }

    expect(collectDiscussionAnswers(messages, parts, 'ok').map((answer) => answer.modelName)).toEqual(['DEEPSEEK'])
  })
})

describe('buildDiscussionTurnParts', () => {
  const answers: DiscussionAnswer[] = [
    { modelId: 'zhishu::deepseek', modelName: 'DeepSeek', text: 'Use a queue.' },
    { modelId: 'zhishu::claude', modelName: 'Claude', text: 'Use a cron job.' }
  ]
  const copy = {
    intro: 'Answers so far:',
    heading: (model: string) => `Answer from ${model}`,
    request: 'Discuss them.',
    chipLabel: '2 model answers',
    chipDescription: 'DeepSeek and Claude'
  }

  it('sends every answer to the models but shows them in the chat as one chip before the request', () => {
    const [part] = buildDiscussionTurnParts(answers, copy)
    if (part.type !== 'text') throw new Error('expected a text part')

    expect(part.text).toContain('### Answer from DeepSeek\n\nUse a queue.')
    expect(part.text).toContain('### Answer from Claude\n\nUse a cron job.')
    expect(part.text.endsWith('Discuss them.')).toBe(true)

    const chip = readCherryMeta(part)?.composer?.tokens[0]
    expect(chip).toMatchObject({ kind: 'reference', label: '2 model answers', textOffset: 0 })
    // The chip hides exactly the answers, so the visible remainder is the request alone.
    expect(part.text.slice(chip?.promptText?.length)).toBe('Discuss them.')
  })
})
