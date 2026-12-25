import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ testConnection: vi.fn(), ownSite: vi.fn() }))

vi.mock('@application', () => ({ application: { get: () => ({ testConnection: mocks.testConnection }) } }))
vi.mock('@main/services/zhishu/ZhishuAccountService', () => ({ zhishuAccountService: { ownSite: mocks.ownSite } }))

import { proxyHandlers } from '../proxy'

const request = { mode: 'system' as const, url: '', bypassRules: '' }
const run = () => proxyHandlers['proxy.test_connection'](request, { senderId: 'main-1' })

describe('proxyHandlers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.ownSite.mockReturnValue('https://site.test')
  })
  afterEach(() => vi.unstubAllGlobals())

  it("tests the way to the account's own site in the Zhishu build", async () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    await run()
    expect(mocks.testConnection).toHaveBeenLastCalledWith({ ...request, target: 'https://site.test/api/status' })

    mocks.ownSite.mockReturnValue(null)
    await run()
    expect(mocks.testConnection).toHaveBeenLastCalledWith({ ...request, target: undefined })
  })

  it('leaves the target to the service in the upstream build', async () => {
    await run()
    expect(mocks.testConnection).toHaveBeenLastCalledWith({ ...request, target: undefined })
  })
})
