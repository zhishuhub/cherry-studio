import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ZhishuSetupGift } from '@shared/ipc/schemas/zhishu'

import ZhishuWelcome from '../ZhishuWelcome'

const mocks = vi.hoisted(() => ({
  gift: undefined as ZhishuSetupGift | undefined,
  claim: vi.fn(),
  openRoute: vi.fn()
}))

vi.mock('@renderer/hooks/useZhishuSetupGift', () => ({
  useZhishuSetupGift: () => ({ gift: mocks.gift, claiming: false, claim: mocks.claim })
}))
vi.mock('@renderer/services/mainWindowNavigation', () => ({ openRoute: mocks.openRoute }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => [key, ...Object.values(values ?? {})].join(' ')
  })
}))

const giftIn = (status: ZhishuSetupGift['status']): ZhishuSetupGift => ({ status, amountDisplay: '$5.00', deadline: 0 })

describe('ZhishuWelcome', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.gift = undefined
  })
  afterEach(cleanup)

  it('claims the gift in place and keeps the welcome open', async () => {
    mocks.gift = giftIn('available')
    const { rerender } = render(<ZhishuWelcome />)
    expect(screen.getByText('zhishu.welcome.gift $5.00')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'zhishu.gift.claim' }))
    // The window says it was received, so no toast repeats it.
    expect(mocks.claim).toHaveBeenCalledExactlyOnceWith({ announce: false })

    mocks.gift = giftIn('claimed')
    rerender(<ZhishuWelcome />)
    expect(screen.getByText('zhishu.welcome.gift_claimed $5.00')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'zhishu.gift.claim' })).not.toBeInTheDocument()
    expect(screen.getByText('zhishu.welcome.title')).toBeInTheDocument()
  })

  it.each(['pending', 'claimed', 'expired', 'unavailable'] as const)(
    'does not mention a gift the account cannot claim (%s)',
    (status) => {
      mocks.gift = giftIn(status)
      render(<ZhishuWelcome />)

      expect(screen.queryByText(/zhishu\.welcome\.gift/)).not.toBeInTheDocument()
    }
  )
})
