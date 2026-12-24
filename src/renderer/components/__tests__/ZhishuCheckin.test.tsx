// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@cherrystudio/ui'
import type { ZhishuCheckin } from '@shared/ipc/schemas/zhishu'

import { ZhishuCheckinMenuRow, ZhishuCheckinPanel } from '../ZhishuCheckin'

const mocks = vi.hoisted(() => ({ request: vi.fn(), success: vi.fn(), error: vi.fn() }))

vi.unmock('@cherrystudio/ui')
vi.mock('@renderer/ipc', () => ({ ipcApi: { request: mocks.request } }))
vi.mock('@renderer/services/toast', () => ({ toast: { success: mocks.success, error: mocks.error } }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => [key, ...Object.values(values ?? {})].join(' ')
  })
}))

const DUE: ZhishuCheckin = {
  enabled: true,
  nextDayIn: 3600,
  checkedInToday: false,
  streak: 5,
  cycleDay: 6,
  rewards: ['$0.20', '$0.20', '$0.30', '$0.30', '$0.50', '$0.50', '$3.00'],
  todayReward: '',
  blockReason: ''
}
const SIGNED: ZhishuCheckin = { ...DUE, checkedInToday: true, streak: 6, todayReward: '$0.50' }

function renderCheckin(state: ZhishuCheckin, afterCheckIn: () => Promise<ZhishuCheckin> = async () => SIGNED) {
  mocks.request.mockImplementation(async (route: string) => {
    if (route === 'zhishu.get_status') return { loggedIn: true, userName: 'lin', site: 'https://site.test' }
    if (route === 'zhishu.get_checkin') return state
    if (route === 'zhishu.check_in') return afterCheckIn()
    throw new Error(`Unexpected request: ${route}`)
  })
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <DropdownMenu modal={false} open>
        <DropdownMenuTrigger>account</DropdownMenuTrigger>
        <DropdownMenuContent>
          <ZhishuCheckinMenuRow />
        </DropdownMenuContent>
      </DropdownMenu>
      <ZhishuCheckinPanel />
    </SWRConfig>
  )
}

describe('Zhishu check-in', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
  })
  // Every test here runs as the Zhishu build; unstubbing would also drop the set-up file's ResizeObserver.
  afterEach(cleanup)

  it('checks in from the account menu and shows the result in the menu and the balance card', async () => {
    renderCheckin(DUE)
    expect(await screen.findByRole('button', { name: 'zhishu.checkin.sign_reward $0.50' })).toBeVisible()
    expect(screen.getAllByRole('listitem').at(-1)).toHaveTextContent('zhishu.checkin.day 7$3')

    await userEvent.click(screen.getByRole('menuitem', { name: 'zhishu.checkin.sign +$0.50' }))

    expect(await screen.findByText('zhishu.checkin.signed')).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent('zhishu.checkin.streak_next 6 $3')
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /zhishu/ })).not.toBeInTheDocument()
    expect(mocks.success).toHaveBeenCalledWith('zhishu.checkin.done_reward $0.50')
  })

  it('says why a check-in got no reward', async () => {
    renderCheckin(DUE, async () => ({ ...SIGNED, todayReward: '', blockReason: 'repeat' }))
    await userEvent.click(await screen.findByRole('button', { name: 'zhishu.checkin.sign_reward $0.50' }))

    expect(await screen.findByRole('status')).toHaveTextContent('zhishu.checkin.no_reward_repeat')
    expect(mocks.success).toHaveBeenCalledWith('zhishu.checkin.no_reward_repeat')
  })

  it('shows the refusal of the site and stays ready to check in', async () => {
    renderCheckin(DUE, async () => {
      throw new Error('签到失败，请稍后再试')
    })
    await userEvent.click(await screen.findByRole('button', { name: 'zhishu.checkin.sign_reward $0.50' }))

    await vi.waitFor(() => expect(mocks.error).toHaveBeenCalledWith('签到失败，请稍后再试'))
    expect(await screen.findByRole('button', { name: 'zhishu.checkin.sign_reward $0.50' })).toBeEnabled()
  })

  it('opens the next check-in by itself once the day of the site has turned', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      renderCheckin(SIGNED)
      expect(await screen.findByText('zhishu.checkin.signed')).toBeVisible()
      const nextDay = { ...DUE, streak: 6, cycleDay: 7 }
      mocks.request.mockImplementation(async (route: string) => (route === 'zhishu.get_checkin' ? nextDay : undefined))

      await act(() => vi.advanceTimersByTimeAsync(3599_000))
      expect(screen.getByText('zhishu.checkin.signed')).toBeVisible()
      await act(() => vi.advanceTimersByTimeAsync(3_000))
      expect(await screen.findByRole('button', { name: 'zhishu.checkin.sign_reward $3.00' })).toBeVisible()
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows nothing on a site without check-in', async () => {
    renderCheckin({ ...DUE, enabled: false })
    await vi.waitFor(() => expect(mocks.request).toHaveBeenCalledWith('zhishu.get_checkin'))
    expect(screen.queryByText(/zhishu\.checkin/)).not.toBeInTheDocument()
  })
})
