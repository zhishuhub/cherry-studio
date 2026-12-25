import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { SerializedError } from '@renderer/types/error'

import { isExplainedTranslateError, keepSiteAnswer } from '../zhishuTranslateError'

/** The error the stream reports, as `translateText` rebuilds it for its callers. */
function translateFailure(source: SerializedError): Error {
  const error = new Error(source.message ?? '')
  keepSiteAnswer(error, source)
  return error
}

const siteAnswer = (message: string, statusCode: number) =>
  ({ name: 'AI_APICallError', message, stack: null, statusCode }) as unknown as SerializedError

describe('translation failures in the Zhishu build', () => {
  beforeEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', true))
  afterEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', false))

  // The text alone says nothing here; the status does.
  it.each([
    ['busy', 'Upstream load is saturated', 429],
    ['signed out', 'token expired', 401],
    ['out of balance', '用户额度不足, 剩余额度: ＄0.00', 403]
  ])('explains a %s answer in the app’s own words', (_case, message, status) => {
    expect(isExplainedTranslateError(translateFailure(siteAnswer(message, status)))).toBe(true)
  })

  it.each(['源语言和目标语言相同', '翻译结果为空内容', '翻译模型未配置'])(
    'shows the local hint 「%s」 as it is',
    (message) => {
      expect(isExplainedTranslateError(new Error(message))).toBe(false)
    }
  )

  it('leaves upstream builds as they were', () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
    const error = translateFailure(siteAnswer('token expired', 401))

    expect(error).not.toHaveProperty('statusCode')
    expect(isExplainedTranslateError(error)).toBe(false)
  })
})
