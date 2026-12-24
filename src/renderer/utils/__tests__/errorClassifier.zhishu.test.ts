import { afterEach, describe, expect, it, vi } from 'vitest'

import type { SerializedError } from '@renderer/types/error'

import { classifyError } from '../errorClassifier'

const refused = (message: string) =>
  ({ name: 'AI_APICallError', message, stack: null, statusCode: 403 }) as unknown as SerializedError

describe('classifyError on the Zhishu site’s out-of-balance replies', () => {
  afterEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', false))

  // The Claude and Gemini formats carry only the text, no insufficient_user_quota code.
  it.each(['用户额度不足, 剩余额度: ＄0.00', '预扣费额度失败, 用户剩余额度: ＄0.01, 需要预扣费额度: ＄0.12'])(
    'reads 「%s」 as out of balance, so the user is offered to top up',
    (message) => {
      vi.stubGlobal('__ZHISHU_MANAGED__', true)
      expect(classifyError(refused(message)).category).toBe('quota')
    }
  )

  it('keeps other refusals as they are', () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    expect(classifyError(refused('该令牌无权使用模型')).category).toBe('permission')
  })
})
