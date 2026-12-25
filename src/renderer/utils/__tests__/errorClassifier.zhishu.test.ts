import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { SerializedError } from '@renderer/types/error'

import { classifyError } from '../errorClassifier'

const failure = (message: string, fields: Record<string, unknown> = {}) =>
  ({ name: 'AI_APICallError', message, stack: null, ...fields }) as unknown as SerializedError
const refused = (message: string) => failure(message, { statusCode: 403 })

beforeEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', true))
afterEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', false))

describe('classifyError on the Zhishu site’s out-of-balance replies', () => {
  // The Claude and Gemini formats carry only the text, no insufficient_user_quota code.
  it.each(['用户额度不足, 剩余额度: ＄0.00', '预扣费额度失败, 用户剩余额度: ＄0.01, 需要预扣费额度: ＄0.12'])(
    'reads 「%s」 as out of balance, so the user is offered to top up',
    (message) => {
      const classification = classifyError(refused(message), 'zhishu')
      expect(classification.category).toBe('quota')
      // The card shows its top-up button only when there is somewhere to go.
      expect(classification.navTarget).not.toBeNull()
    }
  )

  it('keeps other refusals as they are', () => {
    expect(classifyError(refused('该令牌无权使用模型')).category).toBe('permission')
  })
})

describe('classifyError on errors with their own words', () => {
  it('names a disabled account instead of a model problem', () => {
    expect(classifyError(refused('用户已被封禁'), 'zhishu')).toEqual({
      category: 'permission',
      i18nKey: 'zhishu.error.account_disabled',
      navTarget: null
    })
  })

  it('reads a file too large from an agent error that only carries the status in its text', () => {
    expect(classifyError(failure('413: <html>Request Entity Too Large</html>')).category).toBe('payload')
  })

  it.each(['ENOSPC: no space left on device, write', '[SQLITE_FULL] database or disk is full'])(
    'says the disk is full for %s, also when the app raised it itself',
    (message) => {
      expect(classifyError(failure(message, { errorSource: 'local' })).i18nKey).toBe('zhishu.error.disk_full')
    }
  )

  it('does not blame this computer for a full disk on the site', () => {
    const message = 'write /data/tmp/body: no space left on device'
    expect(classifyError(failure(message, { statusCode: 500 }), 'zhishu').category).toBe('server')
    expect(classifyError(failure(`API Error: 500 ${message}`)).i18nKey).not.toBe('zhishu.error.disk_full')
  })

  it('does not take running out of file watchers for a full disk', () => {
    const message = 'ENOSPC: System limit for number of file watchers reached'
    expect(classifyError(failure(message)).i18nKey).not.toBe('zhishu.error.disk_full')
  })

  it('leaves the upstream build alone', () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
    expect(classifyError(refused('用户已被封禁'), 'custom').navTarget).toBe('/settings/provider?id=custom')
  })
})

it('sends a coding tool that lost its sign-in to the account page, where signing in again is done', () => {
  expect(classifyError(failure('Authentication required', { name: 'Error' }))).toEqual({
    category: 'auth',
    i18nKey: 'error.diagnosis.zhishu_local_agent_auth',
    navTarget: '/settings/provider'
  })
})

it('sends the user to settings only where settings can help', () => {
  expect(classifyError(failure('Service Unavailable', { statusCode: 503 }), 'zhishu').navTarget).toBeNull()
  expect(classifyError(failure('model_not_found', { statusCode: 404 }), 'zhishu').navTarget).toBeNull()
  expect(classifyError(failure('net::ERR_CERT_AUTHORITY_INVALID')).navTarget).toBe('/settings/general')
})
