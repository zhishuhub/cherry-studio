import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import useSWR from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { isZhishuTeamMember, rememberZhishuTeamMember } from '@renderer/services/zhishuAppPage'

import { useZhishuAccount } from '../useZhishuAccount'

const mocks = vi.hoisted(() => ({ loggedIn: true, closeNotice: vi.fn() }))

vi.mock('@renderer/ipc', () => ({
  ipcApi: {
    request: vi.fn(async (route: string) => {
      if (route === 'zhishu.logout') mocks.loggedIn = false
      return { loggedIn: mocks.loggedIn, site: 'https://site.test', userName: 'lin' }
    })
  }
}))
vi.mock('../zhishuAccount', () => ({
  closeZhishuSyncFailure: mocks.closeNotice,
  hasPendingZhishuSignIn: () => false,
  loginToZhishu: vi.fn(),
  loginToZhishuWithCode: vi.fn(),
  loginToZhishuWithPassword: vi.fn(),
  prepareZhishuAccount: vi.fn(),
  refreshZhishuAccountModels: vi.fn(),
  showZhishuSyncFailure: vi.fn()
}))

describe('useZhishuAccount', () => {
  beforeEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', true))

  afterEach(() => {
    cleanup()
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
  })

  it('forgets everything it cached about the account on sign-out, and nothing else', async () => {
    rememberZhishuTeamMember(true)
    const { result } = renderHook(() => ({
      account: useZhishuAccount(),
      balance: useSWR('zhishu/balance', async () => '$5.00'),
      gift: useSWR('zhishu/setup-gift', async () => 'available'),
      phone: useSWR('zhishu.phone_available', async () => true),
      toolKey: useSWR(['zhishu/tool-key', 'image'] as const, async () => 'key of lin'),
      agents: useSWR(['/agents'] as const, async () => 'agents')
    }))
    await waitFor(() => {
      expect(result.current.account.status?.loggedIn).toBe(true)
      expect(result.current.toolKey.data).toBe('key of lin')
      expect(result.current.agents.data).toBe('agents')
    })

    await act(() => result.current.account.logout())

    const { account, balance, gift, phone, toolKey, agents } = result.current
    expect(account.status).toMatchObject({ loggedIn: false, site: 'https://site.test' })
    expect([balance.data, gift.data, phone.data, toolKey.data]).toEqual([undefined, undefined, undefined, undefined])
    expect(agents.data).toBe('agents')
    expect(isZhishuTeamMember()).toBe(false)
    expect(mocks.closeNotice).toHaveBeenCalled()
  })
})
