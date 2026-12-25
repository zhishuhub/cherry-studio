import { net } from 'electron'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const account = vi.hoisted(() => ({ signedIn: true }))

vi.mock('@main/data/services/ProviderService', () => ({
  providerService: {
    getByProviderId: () => ({
      isEnabled: account.signedIn,
      apiKeys: account.signedIn ? [{ id: 'key', isEnabled: true }] : [],
      settings: { notes: 'https://site.test' }
    }),
    resolveApiKey: () => ({ value: 'account-key' })
  }
}))

import { EMPTY_ZHISHU_BALANCE } from '@shared/data/presets/zhishuTopUp'

import { ZhishuAccountService } from '../ZhishuAccountService'

const fetchMock = vi.fn()

describe('ZhishuAccountService balance and spend', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    net.fetch = fetchMock
    account.signedIn = true
  })

  it('reads both from the account’s own site', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      Response.json({
        success: true,
        data: url.endsWith('/balance') ? { display: '$3.20', low: false } : { today: '$0.10', month: '$1.00' }
      })
    )

    const service = new ZhishuAccountService()
    await expect(service.getBalance()).resolves.toMatchObject({ display: '$3.20', low: false })
    await expect(service.getSpend()).resolves.toEqual({ today: '$0.10', month: '$1.00' })
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'https://site.test/api/apps/connect/balance',
      'https://site.test/api/apps/connect/spend'
    ])
  })

  // Failing keeps the last balance on screen; an empty one would replace it.
  it.each([
    ['cannot be reached', () => Promise.reject(new Error('net::ERR_CONNECTION_RESET'))],
    ['has a fault', async () => new Response('<html></html>', { status: 502 })]
  ])('fails when the site %s', async (_case, reply) => {
    fetchMock.mockImplementation(reply)
    await expect(new ZhishuAccountService().getBalance()).rejects.toMatchObject({ code: 'ZHISHU_NETWORK' })
    await expect(new ZhishuAccountService().getSpend()).rejects.toMatchObject({ code: 'ZHISHU_NETWORK' })
  })

  it.each([
    ['is too old for it', async () => new Response('<html></html>', { status: 404 })],
    ['refuses', async () => Response.json({ error: { message: '用户已被封禁' } }, { status: 403 })]
  ])('is empty when the site %s', async (_case, reply) => {
    fetchMock.mockImplementation(reply)
    await expect(new ZhishuAccountService().getBalance()).resolves.toEqual(EMPTY_ZHISHU_BALANCE)
    await expect(new ZhishuAccountService().getSpend()).resolves.toEqual({ today: '', month: '' })
  })

  it('is empty without asking the site when signed out', async () => {
    account.signedIn = false
    await expect(new ZhishuAccountService().getBalance()).resolves.toEqual(EMPTY_ZHISHU_BALANCE)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
