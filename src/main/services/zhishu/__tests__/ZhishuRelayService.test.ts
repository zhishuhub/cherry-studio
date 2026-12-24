import { MockApplicationUtils } from '@test-mocks/main/application'
import { powerSaveBlocker } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BaseService } from '@main/core/lifecycle'
import type { OfficialRelayRoute } from '@main/services/remoteAccess/relayAdmission'

const account = vi.hoisted(() => ({
  getStatus: vi.fn(),
  getRelayGrant: vi.fn(),
  onAccountChange: undefined as (() => void) | undefined
}))
vi.mock('../ZhishuAccountService', () => ({ zhishuAccountService: account }))

vi.mock('electron', () => ({ powerSaveBlocker: { start: vi.fn(() => 7), stop: vi.fn() } }))

import { ZhishuRelayService } from '../ZhishuRelayService'

const ORIGIN = 'https://relay.site.test'
const grant = (value: string, ttlMs = 600_000, origin = ORIGIN) => ({
  origin,
  grant: value,
  expiresAt: Date.now() + ttlMs
})

describe('ZhishuRelayService', () => {
  const setRoute = vi.fn<(route: OfficialRelayRoute | null, status?: string) => void>()
  let enabled: boolean
  let onSwitch: () => void
  let powerSource: 'ac' | 'battery'
  let onPowerSource: () => void
  let service: ZhishuRelayService
  const lastRoute = () => setRoute.mock.lastCall?.[0]
  const start = async () => {
    service = new ZhishuRelayService()
    await service._doInit()
    await vi.advanceTimersByTimeAsync(0)
  }

  beforeEach(() => {
    vi.useFakeTimers()
    BaseService.resetInstances()
    setRoute.mockReset()
    account.getStatus.mockReset().mockReturnValue({ loggedIn: true, site: 'https://site.test' })
    account.getRelayGrant.mockReset().mockResolvedValue(grant('first.signature'))
    enabled = true
    powerSource = 'ac'
    vi.mocked(powerSaveBlocker.start).mockClear()
    vi.mocked(powerSaveBlocker.stop).mockClear()
    MockApplicationUtils.setService('PowerService', {
      getPowerSource: () => powerSource,
      onPowerSourceChange: (listener: () => void) => {
        onPowerSource = listener
        return { dispose: () => {} }
      }
    })
    MockApplicationUtils.setService('RemoteAccessService', { setOfficialRelayRoute: setRoute })
    MockApplicationUtils.setService('PreferenceService', {
      get: () => enabled,
      subscribeChange: (_key: string, listener: () => void) => {
        onSwitch = listener
        return () => {}
      }
    })
  })

  afterEach(async () => {
    await service._doStop()
    MockApplicationUtils.resetServices()
    vi.useRealTimers()
  })

  it('asks the site for nothing until phone access is switched on, and drops the relay when it is switched off', async () => {
    enabled = false
    await start()
    expect(account.getRelayGrant).not.toHaveBeenCalled()

    enabled = true
    onSwitch()
    await vi.advanceTimersByTimeAsync(0)
    expect(lastRoute()?.origin).toBe(ORIGIN)

    enabled = false
    onSwitch()
    expect(lastRoute()).toBeNull()
  })

  it('reuses a grant until it is about to expire or the relay refuses it', async () => {
    await start()
    const route = lastRoute()!
    const signal = new AbortController().signal
    await expect(route.getAccessGrant(signal)).resolves.toBe('first.signature')
    expect(account.getRelayGrant).toHaveBeenCalledTimes(1)

    account.getRelayGrant.mockResolvedValue(grant('second.signature', 1_200_000))
    vi.setSystemTime(Date.now() + 590_000)
    await expect(route.getAccessGrant(signal)).resolves.toBe('second.signature')

    account.getRelayGrant.mockResolvedValue(grant('third.signature'))
    route.invalidateAccessGrant('second.signature')
    await expect(route.getAccessGrant(signal)).resolves.toBe('third.signature')
  })

  it('says so when the site has no relay, and tries again soon when it could not be reached', async () => {
    account.getRelayGrant.mockResolvedValue(null)
    await start()
    expect(setRoute).toHaveBeenLastCalledWith(null, 'entitlement_required')
    await vi.advanceTimersByTimeAsync(5_000)
    expect(account.getRelayGrant).toHaveBeenCalledTimes(1)

    account.getRelayGrant.mockRejectedValue(new Error('offline'))
    await vi.advanceTimersByTimeAsync(55_000)
    expect(setRoute).toHaveBeenLastCalledWith(null, 'unavailable')

    account.getRelayGrant.mockResolvedValue(grant('back.signature'))
    await vi.advanceTimersByTimeAsync(5_000)
    expect(lastRoute()?.origin).toBe(ORIGIN)
  })

  it('waits longer after each failure instead of asking a site in trouble every few seconds', async () => {
    account.getRelayGrant.mockRejectedValue(new Error('offline'))
    await start()
    // At 0, 5 and 15 seconds; the next one is due at 35.
    await vi.advanceTimersByTimeAsync(30_000)
    expect(account.getRelayGrant).toHaveBeenCalledTimes(3)
  })

  it('keeps a plugged-in computer awake while phones may connect', async () => {
    await start()
    expect(powerSaveBlocker.start).toHaveBeenCalledWith('prevent-app-suspension')

    powerSource = 'battery'
    onPowerSource()
    expect(powerSaveBlocker.stop).toHaveBeenCalledWith(7)

    powerSource = 'ac'
    onPowerSource()
    enabled = false
    onSwitch()
    expect(powerSaveBlocker.stop).toHaveBeenCalledTimes(2)
  })

  it('drops the relay at once after signing out', async () => {
    await start()
    expect(lastRoute()).not.toBeNull()
    account.getStatus.mockReturnValue({ loggedIn: false, site: 'https://site.test' })
    account.onAccountChange?.()
    expect(lastRoute()).toBeNull()
  })

  it('recovers after the site once answers a renewal without a relay', async () => {
    await start()
    const route = lastRoute()!
    route.invalidateAccessGrant('first.signature')
    account.getRelayGrant.mockResolvedValueOnce(null)
    await expect(route.getAccessGrant(new AbortController().signal)).rejects.toMatchObject({
      status: 'entitlement_required'
    })
    expect(powerSaveBlocker.stop).toHaveBeenCalledTimes(1)

    setRoute.mockClear()
    account.getRelayGrant.mockResolvedValue(grant('again.signature'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(lastRoute()?.origin).toBe(ORIGIN)
  })
})
