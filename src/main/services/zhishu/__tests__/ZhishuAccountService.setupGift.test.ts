import { net } from 'electron'
import { uuid } from 'systeminformation'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('systeminformation', () => ({ uuid: vi.fn() }))

const account = vi.hoisted(() => ({ site: 'https://site.test', apiKey: 'account-key' }))

vi.mock('@main/data/services/ProviderService', () => ({
  providerService: {
    getByProviderId: () => ({
      isEnabled: true,
      apiKeys: [{ id: 'key', isEnabled: true }],
      settings: { notes: account.site }
    }),
    resolveApiKey: () => ({ value: account.apiKey })
  }
}))

import { ZhishuAccountService } from '../ZhishuAccountService'

/** What the site accepts (`giftDeviceKeyPattern`); anything else counts as no device key. */
const SITE_DEVICE_KEY = /^(fp:[0-9a-f]{64}|id:[0-9a-f]{32})$/
const MACHINE_ID = 'abcdef12-1234-5678-9abc-1234567890ab'

const fetchMock = vi.fn()

function setMachineId(os: string) {
  vi.mocked(uuid).mockResolvedValue({ os, hardware: 'board-serial', macs: ['00:11:22:33:44:55'] })
}

function siteReplies(payload: unknown) {
  fetchMock.mockImplementation(async () => new Response(JSON.stringify(payload)))
}

/** Claims with a fresh service, as after a reinstall, and returns the request the site received. */
async function claimAndReadRequest() {
  fetchMock.mockClear()
  await new ZhishuAccountService().claimSetupGift()
  const [url, init] = fetchMock.mock.calls[0]
  return { url, headers: new Headers(init.headers), rawBody: init.body as string, body: JSON.parse(init.body) }
}

describe('ZhishuAccountService setup gift', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    net.fetch = fetchMock
    account.site = 'https://site.test'
    account.apiKey = 'account-key'
    setMachineId(MACHINE_ID)
    siteReplies({ success: true, data: { status: 'claimed', amount_display: '¥5', deadline: 0 } })
  })

  it('claims with a JSON body holding a device key the site accepts', async () => {
    const request = await claimAndReadRequest()

    expect(request.url).toBe('https://site.test/api/apps/connect/setup-gift/claim')
    expect(request.headers.get('content-type')).toBe('application/json')
    expect(request.headers.get('authorization')).toBe('Bearer account-key')
    expect(request.body.device_key).toMatch(SITE_DEVICE_KEY)
  })

  it('keeps the device key across reinstalls and accounts, and tells computers apart', async () => {
    const first = await claimAndReadRequest()

    account.site = 'https://other-site.test'
    account.apiKey = 'another-account-key'
    const sameComputer = await claimAndReadRequest()
    expect(sameComputer.body.device_key).toBe(first.body.device_key)

    setMachineId('abcdef12-1234-5678-9abc-1234567890ac')
    const otherComputer = await claimAndReadRequest()
    expect(otherComputer.body.device_key).not.toBe(first.body.device_key)
  })

  it('never sends the raw machine ID or other hardware identifiers', async () => {
    const { rawBody } = await claimAndReadRequest()

    for (const secret of [MACHINE_ID, MACHINE_ID.replaceAll('-', ''), 'board-serial', '00:11:22:33:44:55']) {
      expect(rawBody).not.toContain(secret)
    }
  })

  it('still asks the site when the computer has no machine ID, and passes its refusal on', async () => {
    setMachineId('')
    siteReplies({ success: false, message: '请用浏览器登录网站领取' })

    await expect(new ZhishuAccountService().claimSetupGift()).rejects.toThrow('请用浏览器登录网站领取')
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({})
  })

  it('reads the gift without a device key', async () => {
    siteReplies({ success: true, data: { status: 'available', amount_display: '¥5', deadline: 100 } })

    await expect(new ZhishuAccountService().getSetupGift()).resolves.toEqual({
      status: 'available',
      amountDisplay: '¥5',
      deadline: 100
    })
    expect(fetchMock.mock.calls[0][0]).toBe('https://site.test/api/apps/connect/setup-gift')
    expect(fetchMock.mock.calls[0][1].body).toBeUndefined()
  })

  // The site keeps listing it as available, and while a gift is offered nobody is shown the way to top up.
  it('stops offering a gift the site would not give', async () => {
    const service = new ZhishuAccountService()
    siteReplies({ success: false, message: '检测到你近期已经领过' })
    await expect(service.claimSetupGift()).rejects.toMatchObject({ code: 'ZHISHU_REJECTED' })

    siteReplies({ success: true, data: { status: 'available', amount_display: '¥5', deadline: 100 } })
    await expect(service.getSetupGift()).resolves.toMatchObject({ status: 'unavailable' })
  })
})
