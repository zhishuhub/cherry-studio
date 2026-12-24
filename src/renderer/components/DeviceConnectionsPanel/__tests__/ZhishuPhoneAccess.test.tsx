import { MockUseCacheUtils } from '@test-mocks/renderer/useCache'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.hoisted(() => vi.fn())
vi.mock('@renderer/ipc', () => ({ ipcApi: { request } }))

import { ZhishuPhoneAccessSwitch, ZhishuPhoneAvailable, ZhishuPhonePairing } from '../ZhishuPhoneAccess'

vi.mock('@cherrystudio/ui', async (importOriginal) => await importOriginal())
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

const save = vi.fn(async () => true)
const preferences = (enabled: boolean) => ({
  values: { enabled, mode: 'auto' as const, origin: '' },
  save,
  isSaving: false
})
const setRelayStatus = (status: 'connecting' | 'entitlement_required' | 'unavailable') =>
  MockUseCacheUtils.setSharedCacheValue('feature.remote_access.relay_status', { status })

describe('Zhishu phone access', () => {
  afterEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', false))

  beforeEach(() => {
    MockUseCacheUtils.resetMocks()
    save.mockReset().mockResolvedValue(true)
  })

  it('switches access on and shows the code by itself once the relay is connected', async () => {
    const onScan = vi.fn()
    const pairing = (enabled: boolean, isReady: boolean) => (
      <ZhishuPhonePairing preferences={preferences(enabled)} isReady={isReady} isBlocked={false} onScan={onScan} />
    )
    const { rerender } = render(pairing(false, false))
    await userEvent.click(screen.getByRole('button', { name: 'zhishu.phone.show_code' }))
    expect(save).toHaveBeenCalledWith({ enabled: true })
    expect(onScan).not.toHaveBeenCalled()

    rerender(pairing(true, true))
    expect(onScan).toHaveBeenCalledTimes(1)
    rerender(pairing(true, true))
    expect(onScan).toHaveBeenCalledTimes(1)
  })

  it('tells users of a site without phone access before they install the phone app', async () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    request.mockResolvedValue(false)
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <ZhishuPhoneAvailable>
          <p>install</p>
        </ZhishuPhoneAvailable>
      </SWRConfig>
    )
    expect(await screen.findByText('zhishu.phone.unsupported')).toBeInTheDocument()
    expect(screen.queryByText('install')).not.toBeInTheDocument()
  })

  it('does not show a code nobody asked for', () => {
    const onScan = vi.fn()
    render(<ZhishuPhonePairing preferences={preferences(true)} isReady isBlocked={false} onScan={onScan} />)
    expect(onScan).not.toHaveBeenCalled()
  })

  it.each([
    ['entitlement_required', 'zhishu.phone.unsupported'],
    ['unavailable', 'zhishu.phone.unreachable']
  ] as const)('explains the relay state %s', (status, message) => {
    setRelayStatus(status)
    render(<ZhishuPhonePairing preferences={preferences(true)} isReady={false} isBlocked={false} onScan={vi.fn()} />)
    expect(screen.getByRole('status')).toHaveTextContent(message)
  })

  it('has one switch once paired', async () => {
    const { rerender } = render(<ZhishuPhoneAccessSwitch preferences={preferences(true)} isReady />)
    expect(screen.getByText('zhishu.phone.connected')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('switch', { name: 'zhishu.phone.access' }))
    expect(save).toHaveBeenCalledWith({ enabled: false })

    rerender(<ZhishuPhoneAccessSwitch preferences={preferences(false)} isReady={false} />)
    expect(screen.queryByText('zhishu.phone.connecting')).not.toBeInTheDocument()
  })
})
