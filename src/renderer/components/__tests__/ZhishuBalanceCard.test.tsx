import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ZhishuSetupGift } from '@shared/ipc/schemas/zhishu'

import { ZhishuBalancePanel } from '../ZhishuBalanceCard'

const mocks = vi.hoisted(() => ({ gift: undefined as Partial<ZhishuSetupGift> | undefined }))

vi.unmock('@cherrystudio/ui')
vi.mock('@renderer/hooks/useZhishuBalance', () => ({
  useZhishuBalance: () => ({
    status: { loggedIn: true, spendLimitReached: false },
    loggedIn: true,
    balance: { data: { display: '$0.00', low: true, teamMember: false } },
    spend: {},
    refresh: vi.fn()
  })
}))
vi.mock('@renderer/hooks/useZhishuSetupGift', () => ({
  useZhishuSetupGift: () => ({ gift: mocks.gift, claiming: false, claim: vi.fn() })
}))
vi.mock('@renderer/hooks/useZhishuCheckin', () => ({ useZhishuCheckin: () => ({ checkin: null }) }))
vi.mock('../ZhishuCheckin', () => ({ ZhishuCheckinPanel: () => null }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

describe('ZhishuBalancePanel on a low balance', () => {
  afterEach(cleanup)

  it('asks to top up', () => {
    mocks.gift = { status: 'claimed' }
    render(<ZhishuBalancePanel />)
    expect(screen.getByRole('status')).toHaveTextContent('zhishu.account.low_hint')
  })

  it('asks for the new user gift instead while it is still to be claimed', () => {
    mocks.gift = { status: 'available', amountDisplay: '$5.00' }
    render(<ZhishuBalancePanel />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'zhishu.gift.claim_short' })).toBeVisible()
  })
})
