import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import ZhishuLoginPage from '../ZhishuLoginPage'

const mocks = vi.hoisted(() => ({ status: { loggedIn: false, siteKnown: false, site: '' } }))

vi.mock('@renderer/pages/settings/ZhishuSettings', () => ({
  useZhishuAccount: () => ({
    status: mocks.status,
    login: vi.fn(),
    loginWithPassword: vi.fn(),
    loginWithCode: vi.fn(),
    cancelLogin: vi.fn()
  })
}))
vi.mock('@renderer/ipc', () => ({
  ipcApi: {
    request: vi.fn(async (route: string) => (route === 'zhishu.check_update' ? { updateAvailable: false } : ''))
  }
}))
vi.mock('@renderer/services/website', () => ({ openExternalWebsite: vi.fn() }))
vi.mock('@renderer/components/WindowControls', () => ({ WindowControls: () => null }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

describe('ZhishuLoginPage guidance', () => {
  afterEach(cleanup)

  it('walks a first sign-in through getting a login code', async () => {
    mocks.status = { loggedIn: false, siteKnown: false, site: '' }
    render(<ZhishuLoginPage />)

    const steps = await screen.findAllByRole('listitem')
    expect(steps.map((step) => step.textContent)).toEqual([
      '1zhishu.login.step1',
      '2zhishu.login.step2',
      '3zhishu.login.step3'
    ])
    expect(screen.getByText('zhishu.login.code_paste_hint')).toBeInTheDocument()
  })

  // The browser sign-in has no box to paste into, so it must not talk about pasting.
  it('leaves the steps and the paste hint out of the browser sign-in', async () => {
    mocks.status = { loggedIn: false, siteKnown: true, site: 'https://site.test' }
    render(<ZhishuLoginPage />)

    expect(await screen.findByText('zhishu.login.code_hint')).toBeInTheDocument()
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
    expect(screen.queryByText('zhishu.login.code_paste_hint')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'zhishu.login.code_mode' }))
    expect(screen.getByText('zhishu.login.code_paste_hint')).toBeInTheDocument()
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
  })
})
