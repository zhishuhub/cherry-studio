import { clipboard, net } from 'electron'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = {
  isEnabled: boolean
  apiKeys: { id: string; key: string; isEnabled: boolean }[]
  settings: { notes?: string; oauthUsername?: string }
  endpointConfigs: Record<string, { baseUrl: string }>
}

const store = vi.hoisted(() => ({ row: null as unknown, clipboard: '' }))
const row = () => store.row as Row | null

vi.mock('electron', () => ({
  app: { getVersion: () => '1.0.0' },
  clipboard: {
    readText: vi.fn(async () => store.clipboard),
    writeText: vi.fn(async (text: string) => {
      store.clipboard = text
    })
  },
  net: { fetch: vi.fn() },
  shell: { openExternal: vi.fn() }
}))

vi.mock('@main/data/services/ProviderService', () => ({
  providerService: {
    getByProviderId: () => {
      if (!row()) throw new Error('No such provider')
      return row()
    },
    create: (dto: { apiKeys: Row['apiKeys']; providerSettings: Row['settings'] } & Pick<Row, 'endpointConfigs'>) => {
      const { apiKeys, endpointConfigs, providerSettings: settings } = dto
      store.row = { isEnabled: false, apiKeys, endpointConfigs, settings }
    },
    update: (_id: string, patch: { providerSettings?: Row['settings'] } & Partial<Row>) => {
      const { providerSettings, ...rest } = patch
      store.row = { ...row(), ...rest, ...(providerSettings && { settings: providerSettings }) }
    },
    replaceApiKeys: (_id: string, apiKeys: Row['apiKeys']) => {
      store.row = { ...row(), apiKeys }
    },
    resolveApiKey: () => ({ value: row()?.apiKeys[0]?.key ?? '' })
  }
}))

import { application } from '@application'
import { ZHISHU_DEFAULT_SITE } from '@shared/data/presets/zhishu'
import { recognizeZhishuSiteError } from '@shared/utils/zhishuSiteError'

import { ZhishuAccountService } from '../ZhishuAccountService'
import { zhishuAccountEpoch } from '../zhishuAccountEpoch'

const CODE = `WB-Z${'a'.repeat(43)}`
const fetchMock = vi.mocked(net.fetch)
const unauthorized = () => Response.json({ error: { message: '无效的令牌' } }, { status: 401 })

type SiteAnswers = Record<string, () => Response | Promise<Response>>

/** Answers by path; a path that is not listed counts as an unreachable site. */
function siteAnswers(answers: SiteAnswers): void {
  fetchMock.mockImplementation(async (input) => {
    const answer = answers[new URL(String(input)).pathname]
    if (!answer) throw new Error('net::ERR_CONNECTION_RESET')
    return answer()
  })
}

const signInReply = (data: Record<string, unknown> = {}) =>
  Response.json({
    success: true,
    data: { site: 'https://site.test', base_url: 'https://api.site.test', api_key: 'key-1', user_name: 'lin', ...data }
  })

async function signedIn(): Promise<ZhishuAccountService> {
  const service = new ZhishuAccountService()
  siteAnswers({ '/api/desktop/password-login': () => signInReply() })
  await service.passwordLogin('site.test', 'lin', 'secret')
  return service
}

describe('ZhishuAccountService sign-in', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    store.row = null
    store.clipboard = ''
  })

  it('stores the website and the API address the site names, not what was typed', async () => {
    const service = new ZhishuAccountService()
    siteAnswers({ '/api/desktop/password-login': () => signInReply({ default_model: 'gpt-6' }) })

    const { status, defaultModel } = await service.passwordLogin('typed.test', 'lin', 'secret')

    expect(String(fetchMock.mock.calls[0][0])).toBe('https://typed.test/api/desktop/password-login')
    expect(status).toMatchObject({ loggedIn: true, site: 'https://site.test', siteKnown: true, userName: 'lin' })
    expect(defaultModel).toBe('gpt-6')
    expect(service.getRelayAccess()).toEqual({ apiHost: 'https://api.site.test', apiKey: 'key-1' })
  })

  it('sends a login code to the main site, takes the account’s own site from the answer and clears the used code', async () => {
    store.clipboard = `  ${CODE}\n`
    const service = new ZhishuAccountService()
    siteAnswers({ '/api/desktop/code-login': () => signInReply({ site: 'https://sub.test' }) })

    const { status } = await service.codeLogin(CODE)

    expect(String(fetchMock.mock.calls[0][0])).toBe(`${ZHISHU_DEFAULT_SITE}/api/desktop/code-login`)
    expect(status.site).toBe('https://sub.test')
    await vi.waitFor(() => expect(store.clipboard).toBe(''))
  })

  it('leaves the clipboard alone when the user has copied something else, or the code was refused', async () => {
    store.clipboard = '会议纪要'
    siteAnswers({ '/api/desktop/code-login': () => signInReply() })
    await new ZhishuAccountService().codeLogin(CODE)
    await new Promise((resolve) => setTimeout(resolve))
    expect(clipboard.writeText).not.toHaveBeenCalled()

    store.clipboard = CODE
    siteAnswers({ '/api/desktop/code-login': () => Response.json({ success: false, message: '登录码过期了' }) })
    await expect(new ZhishuAccountService().codeLogin(CODE)).rejects.toThrow('登录码过期了')
    await new Promise((resolve) => setTimeout(resolve))
    expect(clipboard.writeText).not.toHaveBeenCalled()
  })

  it.each<[string, SiteAnswers[string], string]>([
    ['too many attempts', () => new Response('', { status: 429 }), 'ZHISHU_TOO_MANY_ATTEMPTS'],
    [
      'two-step verification',
      () => Response.json({ success: false, code: 'two_factor_required' }),
      'ZHISHU_TWO_FACTOR_REQUIRED'
    ],
    ['a refusal', () => Response.json({ success: false, message: '密码不对' }), 'ZHISHU_REJECTED'],
    ['no network', () => Promise.reject(new Error('net::ERR_INTERNET_DISCONNECTED')), 'ZHISHU_NETWORK']
  ])('tells %s apart and stores nothing', async (_case, answer, code) => {
    siteAnswers({ '/api/desktop/password-login': answer })
    const service = new ZhishuAccountService()
    await expect(service.passwordLogin('site.test', 'lin', 'secret')).rejects.toMatchObject({ code })
    expect(service.getStatus().loggedIn).toBe(false)
  })
})

describe('ZhishuAccountService key check', () => {
  const broadcast = vi.mocked(application.get('IpcApiService').broadcast)

  beforeEach(() => {
    vi.clearAllMocks()
    store.row = null
  })

  it('signs out when the site no longer knows the key, keeping the site for the next sign-in', async () => {
    const service = await signedIn()
    const epoch = zhishuAccountEpoch()
    siteAnswers({ '/v1/models': unauthorized, '/api/usage/token/': unauthorized })

    await expect(service.verifyStatus()).resolves.toMatchObject({ loggedIn: false, site: 'https://site.test' })
    expect(broadcast).toHaveBeenCalledWith('zhishu.signed_out', expect.objectContaining({ loggedIn: false }))
    expect(zhishuAccountEpoch()).toBeGreaterThan(epoch)
  })

  it.each<[string, SiteAnswers]>([
    ['cannot be reached', {}],
    ['has a fault', { '/v1/models': () => new Response('', { status: 502 }) }],
    ['refuses the key without saying why', { '/v1/models': unauthorized }],
    [
      'could not look the key up',
      { '/v1/models': unauthorized, '/api/usage/token/': () => Response.json({ success: false, message: '查不到' }) }
    ],
    ['is busy', { '/v1/models': unauthorized, '/api/usage/token/': () => new Response('', { status: 429 }) }]
  ])('stays signed in while the site %s', async (_case, answers) => {
    const service = await signedIn()
    siteAnswers(answers)
    await expect(service.verifyStatus()).resolves.toMatchObject({ loggedIn: true, spendLimitReached: false })
    expect(broadcast).not.toHaveBeenCalled()
  })

  it('stays signed in when only the spending limit is used up, and works again once it is raised', async () => {
    const service = await signedIn()
    siteAnswers({
      '/v1/models': unauthorized,
      '/api/apps/connect/balance': unauthorized,
      '/api/usage/token/': () => Response.json({ data: { unlimited_quota: false, total_available: 0 } })
    })

    await expect(service.getBalance()).rejects.toThrow()
    expect(service.getStatus()).toMatchObject({ loggedIn: true, spendLimitReached: true })
    expect(broadcast).toHaveBeenCalledExactlyOnceWith(
      'zhishu.status_changed',
      expect.objectContaining({ spendLimitReached: true })
    )

    // The site counts this question together with browser sign-ins, so refusals in a row ask it once.
    await expect(service.getBalance()).rejects.toThrow()
    const asked = fetchMock.mock.calls.filter(([input]) => String(input).endsWith('/api/usage/token/'))
    expect(asked).toHaveLength(1)

    siteAnswers({ '/api/apps/connect/balance': () => Response.json({ success: true, data: { display: '$8.00' } }) })
    await expect(service.getBalance()).resolves.toMatchObject({ display: '$8.00' })
    expect(service.getStatus().spendLimitReached).toBe(false)
    expect(broadcast).toHaveBeenLastCalledWith(
      'zhishu.status_changed',
      expect.objectContaining({ spendLimitReached: false })
    )
  })

  it('does not sign out the account that came in while the old key was being checked', async () => {
    const service = await signedIn()
    const checking = Promise.withResolvers<Response>()
    siteAnswers({ '/v1/models': () => checking.promise, '/api/usage/token/': unauthorized })
    const check = service.verifyStatus()

    service.logout()
    siteAnswers({
      '/api/desktop/password-login': () => signInReply({ api_key: 'key-2', user_name: 'wang' }),
      '/api/usage/token/': unauthorized
    })
    await service.passwordLogin('site.test', 'wang', 'secret')
    checking.resolve(unauthorized())

    await expect(check).resolves.toMatchObject({ loggedIn: true, userName: 'wang' })
    expect(service.getRelayAccess()?.apiKey).toBe('key-2')
  })

  it('tells a model request that the limit is used up in words the app recognizes', async () => {
    const service = await signedIn()
    siteAnswers({
      '/v1/models': unauthorized,
      '/api/usage/token/': () => Response.json({ data: { unlimited_quota: false, total_available: -5 } })
    })
    const reply = await service.watchFetch(async () => unauthorized())('https://api.site.test/v1/chat/completions')

    const body = (await reply.json()) as { error: { message: string } }
    expect(reply.status).toBe(403)
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    expect(recognizeZhishuSiteError(body.error.message)?.i18nKey).toBe('zhishu.error.spend_limit')
    vi.unstubAllGlobals()
  })

  it('calls the model busy instead of the sign-in expired while the key itself still works', async () => {
    const service = await signedIn()
    siteAnswers({ '/v1/models': () => Response.json({ data: [] }) })
    const reply = await service.watchFetch(async () => unauthorized())('https://api.site.test/v1/chat/completions')

    // Still a 401, which no client sends again by itself.
    expect(reply.status).toBe(401)
    const body = (await reply.json()) as { error: { message: string } }
    expect(body.error.message).toContain('无效的令牌')
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    expect(recognizeZhishuSiteError(body.error.message)?.i18nKey).toBe('zhishu.error.model_busy')
    vi.unstubAllGlobals()
    expect(service.getStatus().loggedIn).toBe(true)
  })

  it('passes a 401 on as it is while the site can not say whether the key works', async () => {
    const service = await signedIn()
    siteAnswers({})
    const refused = unauthorized()
    await expect(
      service.watchFetch(async () => refused)('https://api.site.test/v1/chat/completions')
    ).resolves.toBe(refused)
  })
})

describe('ZhishuAccountService tool key', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    store.row = null
  })

  const toolKey = () => Response.json({ success: true, data: { api_key: 'tool-key', model: 'gpt-6.3-astra' } })
  const siteStatus = (data: Record<string, unknown>) => () => Response.json({ success: true, data })

  it('tells Codex to use WebSocket once the site opens it to everyone', async () => {
    const service = await signedIn()
    siteAnswers({ '/api/apps/connect/tool-key': toolKey, '/api/status': siteStatus({ responses_websocket: true }) })
    await expect(service.getToolKey('codex')).resolves.toMatchObject({ apiKey: 'tool-key', responsesWebSocket: true })
  })

  it.each<[string, SiteAnswers]>([
    ['keeps it off', { '/api/status': siteStatus({}) }],
    ['does not answer about it', {}],
    ['answers something unreadable', { '/api/status': () => new Response('<html>', { status: 502 }) }]
  ])('still gives the key, without WebSocket, when the site %s', async (_case, answers) => {
    const service = await signedIn()
    siteAnswers({ '/api/apps/connect/tool-key': toolKey, ...answers })
    const key = await service.getToolKey('codex')
    expect(key.apiKey).toBe('tool-key')
    expect(key.responsesWebSocket).toBeUndefined()
  })

  it('asks about WebSocket for Codex only', async () => {
    const service = await signedIn()
    siteAnswers({ '/api/apps/connect/tool-key': toolKey, '/api/status': siteStatus({ responses_websocket: true }) })
    await expect(service.getToolKey('claude')).resolves.not.toHaveProperty('responsesWebSocket')
    expect(fetchMock.mock.calls.filter(([input]) => String(input).endsWith('/api/status'))).toHaveLength(0)
  })
})
