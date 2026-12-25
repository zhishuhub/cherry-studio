import { render, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ZhishuAutostartPrompt } from '../ZhishuAutostartPrompt'

const mocks = vi.hoisted(() => ({
  total: 0,
  launchOnBoot: false,
  setLaunchOnBoot: vi.fn(),
  confirm: vi.fn(),
  success: vi.fn(),
  error: vi.fn()
}))

vi.mock('@renderer/data/hooks/useDataApi', () => ({
  useQuery: () => ({ data: { items: [], total: mocks.total }, refetch: vi.fn() }),
  useDataChange: vi.fn()
}))
vi.mock('@renderer/data/hooks/usePreference', () => ({
  usePreference: () => [mocks.launchOnBoot, mocks.setLaunchOnBoot]
}))
vi.mock('@renderer/services/popup', () => ({ popup: { confirm: mocks.confirm } }))
vi.mock('@renderer/services/toast', () => ({ toast: { success: mocks.success, error: mocks.error } }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

function showTotals(...totals: number[]) {
  mocks.total = totals[0]
  const view = render(<ZhishuAutostartPrompt />)
  for (const total of totals.slice(1)) {
    mocks.total = total
    view.rerender(<ZhishuAutostartPrompt />)
  }
}

// The question is asked once per run of the app, so the order of these tests matters.
describe('ZhishuAutostartPrompt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.launchOnBoot = false
  })

  it('leaves people alone who already have tasks', () => {
    showTotals(1)
    showTotals(2, 1)
    showTotals(3, 4)

    expect(mocks.confirm).not.toHaveBeenCalled()
  })

  it('has nothing to ask when the app already starts with the computer', () => {
    mocks.launchOnBoot = true
    showTotals(0, 1)

    expect(mocks.confirm).not.toHaveBeenCalled()
  })

  it('turns it on after the first task when the user agrees, and does not ask again', async () => {
    mocks.confirm.mockResolvedValue(true)
    showTotals(0, 1)

    await waitFor(() => expect(mocks.setLaunchOnBoot).toHaveBeenCalledWith(true))
    showTotals(0, 1)
    expect(mocks.confirm).toHaveBeenCalledTimes(1)
  })
})
