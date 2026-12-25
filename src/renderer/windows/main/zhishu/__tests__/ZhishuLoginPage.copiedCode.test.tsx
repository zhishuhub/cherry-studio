import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import ZhishuLoginPage from '../ZhishuLoginPage'

const mocks = vi.hoisted(() => ({ loginWithCode: vi.fn(async () => undefined), clipboardCode: '' }))

vi.mock('@renderer/pages/settings/ZhishuSettings', () => ({
  useZhishuAccount: () => ({
    status: { loggedIn: false, siteKnown: true, site: 'https://site.test' },
    login: vi.fn(),
    loginWithPassword: vi.fn(),
    loginWithCode: mocks.loginWithCode,
    cancelLogin: vi.fn()
  })
}))
vi.mock('@renderer/ipc', () => ({
  ipcApi: {
    request: vi.fn(async (route: string) =>
      route === 'zhishu.check_update' ? { updateAvailable: false } : mocks.clipboardCode
    )
  }
}))
vi.mock('@renderer/services/website', () => ({ openExternalWebsite: vi.fn() }))
vi.mock('@renderer/components/WindowControls', () => ({ WindowControls: () => null }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

describe('ZhishuLoginPage with a copied login code', () => {
  afterEach(cleanup)

  it('signs in with a copied code once, not again on the page a sign-out opens', async () => {
    mocks.clipboardCode = 'WB-used'
    const first = render(<ZhishuLoginPage />)
    await waitFor(() => expect(mocks.loginWithCode).toHaveBeenCalledExactlyOnceWith('WB-used'))
    first.unmount()

    // Signed out by the site: the code is still on the clipboard, and the reason must stay readable.
    render(<ZhishuLoginPage expired />)
    window.dispatchEvent(new Event('focus'))
    await new Promise((resolve) => setTimeout(resolve))
    expect(mocks.loginWithCode).toHaveBeenCalledOnce()
    expect(screen.getByRole('alert')).toHaveTextContent('zhishu.login.expired')

    mocks.clipboardCode = 'WB-new'
    window.dispatchEvent(new Event('focus'))
    await waitFor(() => expect(mocks.loginWithCode).toHaveBeenLastCalledWith('WB-new'))
  })
})
