import { net } from 'electron'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@main/data/services/ProviderService', () => ({
  providerService: {
    getByProviderId: () => ({
      isEnabled: true,
      apiKeys: [{ id: 'key', isEnabled: true }],
      settings: { notes: 'https://site.test' }
    }),
    resolveApiKey: () => ({ value: 'account-key' })
  }
}))

import { ZhishuAccountService } from '../ZhishuAccountService'

const fetchMock = vi.fn()
const reply = (data: Record<string, unknown>) =>
  fetchMock.mockResolvedValue(
    Response.json({
      success: true,
      data: {
        enabled: true,
        origin: 'https://relay.site.test',
        grant: 'payload.signature',
        expires_at: '2020-01-01T00:10:00Z',
        ...data
      }
    })
  )

describe('ZhishuAccountService relay grant', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    net.fetch = fetchMock
  })

  it('takes the grant even when this computer’s clock says it is long over', async () => {
    reply({})
    await expect(new ZhishuAccountService().getRelayGrant()).resolves.toEqual({
      origin: 'https://relay.site.test',
      grant: 'payload.signature',
      expiresAt: Date.parse('2020-01-01T00:10:00Z')
    })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://site.test/api/apps/connect/relay-grant',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('reports no relay when the site has none', async () => {
    reply({ enabled: false })
    await expect(new ZhishuAccountService().getRelayGrant()).resolves.toBeNull()
  })

  it.each([{ origin: 'http://relay.site.test' }, { grant: 'not a grant' }, { expires_at: 'soon' }])(
    'refuses an unusable answer: %o',
    async (bad) => {
      reply(bad)
      await expect(new ZhishuAccountService().getRelayGrant()).rejects.toThrow()
    }
  )
})
