import { net } from 'electron'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const account = vi.hoisted(() => ({ access: null as { apiHost: string; apiKey: string } | null }))
vi.mock('../ZhishuAccountService', () => ({
  zhishuAccountService: { getRelayAccess: () => account.access, getStatus: () => ({ site: 'https://site.test' }) }
}))

import { sendZhishuUserReport } from '../zhishuUserReport'

const fetchMock = vi.fn()
const report = { message: '这个模型现在有点忙', detail: '这个模型现在有点忙\nStatus: 503' }

describe('sendZhishuUserReport', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    net.fetch = fetchMock
    account.access = { apiHost: 'https://api.test', apiKey: 'account-key' }
  })

  it('files the text under its own kind with the account key', async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, data: { accepted: true } }))
    await expect(sendZhishuUserReport(report)).resolves.toBe(true)

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://site.test/api/apps/connect/error-report')
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer account-key')
    expect(JSON.parse(init.body)).toMatchObject({ kind: 'user_report', ...report })
  })

  it.each([
    ['drops it over the hourly limit', () => Response.json({ success: true, data: { accepted: false } })],
    ['refuses it', () => Response.json({ success: false, message: '参数错误' })],
    ['is too old for it', () => new Response('<html></html>', { status: 404 })],
    ['does not take the key', () => Response.json({ error: { message: 'invalid' } }, { status: 401 })]
  ])('is not received when the site %s', async (_case, reply) => {
    fetchMock.mockResolvedValue(reply())
    await expect(sendZhishuUserReport(report)).resolves.toBe(false)
  })

  it('is not received offline or signed out', async () => {
    fetchMock.mockRejectedValue(new Error('net::ERR_INTERNET_DISCONNECTED'))
    await expect(sendZhishuUserReport(report)).resolves.toBe(false)

    fetchMock.mockClear()
    account.access = null
    await expect(sendZhishuUserReport(report)).resolves.toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
