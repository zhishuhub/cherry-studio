import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ZhishuBalance } from '@shared/ipc/schemas/zhishu'

import ZhishuImageCreditHint from '../ZhishuImageCreditHint'

const mocks = vi.hoisted(() => ({ balance: undefined as Partial<ZhishuBalance> | undefined }))

vi.mock('@renderer/hooks/useZhishuBalance', () => ({
  // Signed out keeps the hint from asking for the top-up info.
  useZhishuBalance: () => ({ loggedIn: false, balance: { data: mocks.balance }, refresh: vi.fn() })
}))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { number?: number; left?: number }) =>
      [key, values?.number, values?.left].filter((part) => part !== undefined).join(' ')
  })
}))

const withVouchers = (imageCredits: number, imageCreditModels: string[] | null = ['gpt-image-2']) => ({
  imageCreditsEnabled: true,
  imageCredits,
  imageCreditModels
})
const show = (images = 1) =>
  render(<ZhishuImageCreditHint again model="gpt-image-2" images={images} generating={false} />)

describe('the price of drawing a finished picture again', () => {
  afterEach(cleanup)

  it('is given in vouchers while they cover it', () => {
    mocks.balance = withVouchers(12)
    show()
    expect(screen.getByRole('status')).toHaveTextContent('zhishu.paintings.credits_again_one 12')
    cleanup()
    show(4)
    expect(screen.getByRole('status')).toHaveTextContent('zhishu.paintings.credits_again_many 4 12')
  })

  it.each([
    ['an account without vouchers', { imageCreditsEnabled: false, imageCredits: null, imageCreditModels: [] }],
    ['vouchers all used up', withVouchers(0)],
    ['a model vouchers do not pay for', withVouchers(12, ['another-model'])]
  ])('is the balance for %s', (_case, balance) => {
    mocks.balance = balance
    show()
    expect(screen.getByRole('status')).toHaveTextContent('zhishu.paintings.credits_again_balance')
  })

  it('is left out while it is unknown whether vouchers pay', () => {
    mocks.balance = undefined
    show()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    cleanup()
    mocks.balance = withVouchers(12, null)
    show()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
