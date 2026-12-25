import { describe, expect, it, vi } from 'vitest'

vi.mock('@renderer/i18n/resolver', () => ({ default: { t: (key: string) => key } }))

import type { SerializedError } from '@renderer/types/error'

import { buildZhishuErrorReport, cleanErrorWords } from '../zhishuErrorReport'

const labels = { model: 'Model', status: 'Status' }
const error = (fields: Record<string, unknown>) =>
  ({ name: 'AI_APICallError', message: 'failed', stack: 'at secret.ts:1', ...fields }) as unknown as SerializedError

describe('cleanErrorWords', () => {
  it.each([
    [String.raw`ENOENT: 'C:\Users\Zhang San\Desktop\a.txt'`, String.raw`ENOENT: 'C:\Users\***\Desktop\a.txt'`],
    [String.raw`{"path":"C:\\Users\\zhang\\a.txt"}`, String.raw`{"path":"C:\\Users\\***\\a.txt"}`],
    ['cannot read /Users/zhang/work/a.txt', 'cannot read /Users/***/work/a.txt'],
    ['cwd is /home/zhang', 'cwd is /home/***']
  ])('hides the user name in %s', (text, expected) => {
    expect(cleanErrorWords(text)).toBe(expected)
  })

  it('hides keys', () => {
    const cleaned = cleanErrorWords('Incorrect API key provided: sk-abcdefghijklmnopqrstuvwxyz0123456789')
    expect(cleaned).toContain('Incorrect API key provided')
    expect(cleaned).not.toContain('abcdefghij')
  })

  it('drops what the error quotes from the conversation', () => {
    expect(cleanErrorWords('Invalid input for tool Write: JSON parsing failed: Text: {"content":"my diary"}.')).toBe(
      'Invalid input for tool Write: JSON parsing failed'
    )
    expect(cleanErrorWords('Type validation failed: Value: {"text":"my diary"}.\nError message: bad shape')).toBe(
      'Type validation failed. Error message: bad shape'
    )
  })
})

describe('buildZhishuErrorReport', () => {
  it('holds the heading, the error in its own words, the model and the status, never the request or the stack', () => {
    const report = buildZhishuErrorReport({
      heading: '这个模型现在有点忙',
      error: error({
        message: 'Service Unavailable',
        statusCode: 503,
        responseBody: JSON.stringify({ error: { message: 'no available channel' } }),
        requestBodyValues: { messages: [{ content: 'my diary' }] }
      }),
      modelId: 'gpt-6',
      labels
    })
    expect(report).toBe('这个模型现在有点忙\nno available channel\nModel: gpt-6\nStatus: 503')
  })

  it.each([
    ['Request refused: {"messages":[{"role":"user","content":"my diary"}]}', 'Request refused:'],
    ['Bad items: ["my diary"]', 'Bad items:'],
    ['[SQLITE_BUSY] database is locked', '[SQLITE_BUSY] database is locked'],
    ['{"content":"my diary"}', 'AI_APICallError']
  ])('takes only the words before quoted data in %s', (message, words) => {
    expect(buildZhishuErrorReport({ heading: '出错了', error: error({ message }), labels })).toBe(`出错了\n${words}`)
  })

  it('does not say the same thing twice', () => {
    expect(buildZhishuErrorReport({ heading: 'failed', error: error({}), labels })).toBe('failed')
  })
})
