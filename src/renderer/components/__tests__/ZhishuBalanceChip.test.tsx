import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ZhishuBalance, ZhishuSetupGift } from '@shared/ipc/schemas/zhishu'

import ZhishuBalanceChip from '../ZhishuBalanceChip'

const mocks = vi.hoisted(() => ({
  limitReached: false,
  balance: undefined as Partial<ZhishuBalance> | undefined,
  gift: undefined as Partial<ZhishuSetupGift> | undefined
}))

vi.unmock('@cherrystudio/ui')
vi.mock('@renderer/hooks/useZhishuBalance', () => ({
  useZhishuBalance: () => ({
    status: { loggedIn: true, spendLimitReached: mocks.limitReached },
    loggedIn: true,
    balance: { data: mocks.balance }
  })
}))
vi.mock('@renderer/hooks/useZhishuSetupGift', () => ({ useZhishuSetupGift: () => ({ gift: mocks.gift }) }))
vi.mock('../ZhishuBalanceCard', () => ({ ZhishuBalancePanel: () => null }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, values?: { amount?: string }) => [key, values?.amount].join(' ').trim() })
}))

const chip = () => screen.queryByRole('button')

describe('ZhishuBalanceChip', () => {
  afterEach(cleanup)

  it('names a gift the new user has yet to claim in front of the balance', () => {
    mocks.balance = { display: '$1.20', low: false }
    mocks.gift = { status: 'available', amountDisplay: '$5.00' }
    render(<ZhishuBalanceChip />)
    expect(chip()).toHaveTextContent('zhishu.gift.chip $5.00·$1.20')
  })

  it('says the spending limit is used up, even when the balance could not be read', () => {
    mocks.limitReached = true
    mocks.balance = undefined
    render(<ZhishuBalanceChip />)
    expect(chip()).toHaveTextContent('zhishu.account.chip_limit')
    expect(chip()).not.toHaveTextContent('zhishu.gift.chip')
  })

  it('stays away while there is nothing to show yet', () => {
    mocks.limitReached = false
    mocks.balance = undefined
    render(<ZhishuBalanceChip />)
    expect(chip()).not.toBeInTheDocument()
  })
})
