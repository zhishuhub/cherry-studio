import { describe, expect, it } from 'vitest'

import type { UniqueModelId } from '@shared/data/types/model'

import { zhishuModelMark } from '../zhishuModelMarks'

const model = (modelId: string) => ({ id: `zhishu::${modelId}` as UniqueModelId, apiModelId: modelId })

describe('zhishuModelMark', () => {
  it('marks the default model as recommended and the quick assistant’s cheaper one as such', () => {
    expect(zhishuModelMark(model('gpt-6.3-astra'), 'zhishu::gpt-6.3-astra', 'zhishu::gemini-3.6-flash')).toBe(
      'recommended'
    )
    expect(zhishuModelMark(model('gemini-3.6-flash'), 'zhishu::gpt-6.3-astra', 'zhishu::gemini-3.6-flash')).toBe(
      'cheaper'
    )
    expect(zhishuModelMark(model('gpt-6.3-sol'), 'zhishu::gpt-6.3-astra', 'zhishu::gemini-3.6-flash')).toBeUndefined()
  })

  it('does not call an expensive model cheap because the user gave it to the quick assistant', () => {
    expect(zhishuModelMark(model('claude-opus-5-6'), 'zhishu::gpt-6.3-sol', 'zhishu::claude-opus-5-6')).toBeUndefined()
    // "gemini" is not "mini".
    expect(zhishuModelMark(model('gemini-3-pro'), 'zhishu::gpt-6.3-astra', 'zhishu::gemini-3-pro')).toBeUndefined()
  })

  it('shows one mark when both defaults are the same model', () => {
    expect(zhishuModelMark(model('gpt-5-mini'), 'zhishu::gpt-5-mini', 'zhishu::gpt-5-mini')).toBe('recommended')
  })
})
