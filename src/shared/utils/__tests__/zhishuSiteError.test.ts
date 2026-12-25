import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  recognizeZhishuSiteError,
  ZHISHU_MODEL_BUSY_ERROR_KEY,
  ZHISHU_MODEL_BUSY_MESSAGE,
  ZHISHU_SPEND_LIMIT_ERROR_KEY,
  ZHISHU_SPEND_LIMIT_MESSAGE
} from '../zhishuSiteError'

describe('recognizeZhishuSiteError', () => {
  beforeEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', true))
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    ['用户已被封禁', 'permission', 'zhishu.error.account_disabled'],
    ['403: {"error":{"message":"User has been banned"}}', 'permission', 'zhishu.error.account_disabled'],
    ['主账号已停用，子账号暂时不能调用', 'permission', 'zhishu.error.owner_disabled'],
    ['您的 IP 不在令牌允许访问的列表中', 'permission', 'zhishu.error.ip_blocked'],
    [
      'token quota is not enough, token remain quota: ＄0.01, need quota: ＄0.12',
      'permission',
      ZHISHU_SPEND_LIMIT_ERROR_KEY
    ],
    [ZHISHU_SPEND_LIMIT_MESSAGE, 'permission', ZHISHU_SPEND_LIMIT_ERROR_KEY],
    // The model's own words are quoted behind it, and here they are not about the user's balance.
    [`${ZHISHU_MODEL_BUSY_MESSAGE}（额度不足）`, 'server', ZHISHU_MODEL_BUSY_ERROR_KEY],
    ['订阅额度不足或未配置订阅: subscription exhausted', 'quota', 'error.diagnosis.quota'],
    ['用户额度不足, 剩余额度: ＄0.00', 'quota', 'error.diagnosis.quota'],
    ['内容审计未通过', 'content', 'error.diagnosis.content'],
    ['API Error: 413 request body too large', 'payload', 'error.diagnosis.payload']
  ])('reads 「%s」', (text, category, i18nKey) => {
    expect(recognizeZhishuSiteError(text)).toEqual({ category, i18nKey })
  })

  it('goes by the HTTP status when it is known apart from the text', () => {
    expect(recognizeZhishuSiteError('Payload Too Large', 413)?.category).toBe('payload')
    expect(recognizeZhishuSiteError('413: too large', 400)).toBeNull()
  })

  it('leaves everything else, and the upstream build, to the general rules', () => {
    expect(recognizeZhishuSiteError('该令牌无权使用模型')).toBeNull()
    expect(recognizeZhishuSiteError('')).toBeNull()
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
    expect(recognizeZhishuSiteError('用户已被封禁')).toBeNull()
  })
})
