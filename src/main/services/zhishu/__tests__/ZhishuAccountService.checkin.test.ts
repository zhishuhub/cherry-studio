import { net } from 'electron'
import { uuid } from 'systeminformation'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('systeminformation', () => ({ uuid: vi.fn() }))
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
const NONE = {
  enabled: false,
  nextDayIn: 0,
  checkedInToday: false,
  streak: 0,
  cycleDay: 1,
  rewards: [],
  todayReward: '',
  blockReason: ''
}

describe('ZhishuAccountService check-in', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    net.fetch = fetchMock
    vi.mocked(uuid).mockResolvedValue({ os: 'abcdef12-1234-5678-9abc-1234567890ab', hardware: '', macs: [] })
  })

  it('checks in with the account key and a device key the site accepts, and returns the new state', async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        success: true,
        data: {
          enabled: true,
          next_day_in: 3600,
          checked_in_today: true,
          streak: 6,
          cycle_day: 6,
          rewards: ['$0.20', '$3.00'],
          today_reward: '$0.50',
          block_reason: ''
        }
      })
    )

    await expect(new ZhishuAccountService().checkIn()).resolves.toEqual({
      enabled: true,
      nextDayIn: 3600,
      checkedInToday: true,
      streak: 6,
      cycleDay: 6,
      rewards: ['$0.20', '$3.00'],
      todayReward: '$0.50',
      blockReason: ''
    })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://site.test/api/apps/connect/checkin')
    expect(init.method).toBe('POST')
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer account-key')
    expect(JSON.parse(init.body).device_key).toMatch(/^fp:[0-9a-f]{64}$/)
  })

  it('passes the refusal of the site on', async () => {
    fetchMock.mockResolvedValue(Response.json({ success: false, message: '今天已经签到过了' }))
    await expect(new ZhishuAccountService().checkIn()).rejects.toThrow('今天已经签到过了')
  })

  it.each([
    ['has check-in off', () => Response.json({ success: true, data: { enabled: false, rewards: [] } })],
    ['is too old for it', () => new Response('<html></html>', { status: 404 })],
    ['refuses a team member', () => Response.json({ success: false, message: '子账号不能领取额度' })]
  ])('reports no check-in when the site %s', async (_case, reply) => {
    fetchMock.mockImplementation(async () => reply())
    await expect(new ZhishuAccountService().getCheckin()).resolves.toEqual(NONE)
  })

  it.each([
    ['cannot be reached', () => Promise.reject(new Error('net::ERR_CONNECTION_RESET'))],
    ['has a fault', async () => Response.json({ success: false, message: '数据库出错' }, { status: 500 })]
  ])('fails instead of hiding the check-in when the site %s', async (_case, reply) => {
    fetchMock.mockImplementation(reply)
    await expect(new ZhishuAccountService().getCheckin()).rejects.toMatchObject({ code: 'ZHISHU_NETWORK' })
  })
})
