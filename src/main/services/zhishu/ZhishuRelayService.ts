import { powerSaveBlocker } from 'electron'

import { application } from '@application'
import { loggerService } from '@logger'
import { BaseService, Conditional, DependsOn, Injectable, Phase, ServicePhase, when } from '@main/core/lifecycle'
import { type OfficialRelayRoute, RelayAdmissionError } from '@main/services/remoteAccess/relayAdmission'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

import { zhishuAccountService, type ZhishuRelayGrant } from './ZhishuAccountService'

const logger = loggerService.withContext('ZhishuRelayService')
const CHECK_INTERVAL_MS = 60_000
/** The first retry; each further one waits twice as long, up to the regular check. */
const RETRY_DELAY_MS = 5_000
/** A grant this close to its end is renewed before the next connection. */
const EXPIRY_MARGIN_MS = 15_000

/**
 * Zhishu Workbench: phones reach this computer through the relay the user's site names. The site signs a short-lived
 * grant for the signed-in account, so the relay serves its users only; the phone itself needs none. This stands in for
 * upstream's Cherry Cloud relay (`OfficialRelayAccessService`) and hands RemoteAccessService the same kind of route.
 */
@Injectable('ZhishuRelayService')
@ServicePhase(Phase.WhenReady)
@DependsOn(['RemoteAccessService', 'PowerService'])
@Conditional(when(() => isZhishuManaged(), 'Zhishu Workbench only'))
export class ZhishuRelayService extends BaseService {
  private grant?: ZhishuRelayGrant
  /** The site whose relay is in use; undefined while there is none. */
  private site?: string
  private syncing = false
  private retryTimer?: ReturnType<typeof setTimeout>
  private retryDelay = RETRY_DELAY_MS
  private awakeBlocker?: number

  protected onReady(): void {
    this.registerDisposable(
      application
        .get('PreferenceService')
        .subscribeChange('feature.remote_access.relay_enabled', () => void this.restart())
    )
    zhishuAccountService.onAccountChange = () => void this.restart()
    // Asks again when the site had no relay, or stopped having one.
    this.registerInterval(() => this.sync(), CHECK_INTERVAL_MS)
    this.registerDisposable(application.get('PowerService').onPowerSourceChange(() => this.updateKeepAwake()))
    this.registerDisposable(() => {
      zhishuAccountService.onAccountChange = undefined
      clearTimeout(this.retryTimer)
      this.site = undefined
      this.updateKeepAwake()
    })
    void this.sync()
  }

  /** The switch or the account changed: drop what was in use, along with any message about it, and start over. */
  private restart(): Promise<void> {
    clearTimeout(this.retryTimer)
    this.retryDelay = RETRY_DELAY_MS
    this.site = undefined
    this.grant = undefined
    this.updateKeepAwake()
    application.get('RemoteAccessService').setOfficialRelayRoute(null)
    return this.sync()
  }

  private async sync(): Promise<void> {
    const wanted = this.wantedSite()
    if (this.syncing || !wanted || wanted === this.site) return
    clearTimeout(this.retryTimer)
    const remote = application.get('RemoteAccessService')
    this.syncing = true
    try {
      const { origin } = await this.requestGrant()
      if (!this.isReady) return
      if (this.wantedSite() === wanted) {
        this.site = wanted
        this.retryDelay = RETRY_DELAY_MS
        remote.setOfficialRelayRoute(this.createRoute(origin))
        this.updateKeepAwake()
      }
    } catch (error) {
      if (!this.isReady) return
      if (this.wantedSite() === wanted) {
        const status = error instanceof RelayAdmissionError ? error.status : 'unavailable'
        logger.warn('No relay from the Zhishu site', { status })
        remote.setOfficialRelayRoute(null, status)
        // A site without a relay is asked again on the next check only.
        if (status === 'unavailable') {
          this.retryTimer = setTimeout(() => void this.sync(), this.retryDelay)
          this.retryDelay = Math.min(this.retryDelay * 2, CHECK_INTERVAL_MS)
        }
      }
    } finally {
      this.syncing = false
    }
    // The switch or the account may have changed while the site was answering.
    if (this.wantedSite() !== wanted) await this.sync()
  }

  /** A sleeping computer can't be reached from outside, so a plugged-in one stays awake while phones may connect. */
  private updateKeepAwake(): void {
    const wanted = this.site !== undefined && application.get('PowerService').getPowerSource() !== 'battery'
    if (wanted === (this.awakeBlocker !== undefined)) return
    if (this.awakeBlocker === undefined) this.awakeBlocker = powerSaveBlocker.start('prevent-app-suspension')
    else {
      powerSaveBlocker.stop(this.awakeBlocker)
      this.awakeBlocker = undefined
    }
  }

  /** The signed-in site, while phone access is switched on. */
  private wantedSite(): string | undefined {
    if (!application.get('PreferenceService').get('feature.remote_access.relay_enabled')) return undefined
    const { loggedIn, site } = zhishuAccountService.getStatus()
    return loggedIn ? site : undefined
  }

  private async requestGrant(): Promise<ZhishuRelayGrant> {
    const grant = await zhishuAccountService.getRelayGrant()
    if (!grant) throw new RelayAdmissionError('entitlement_required')
    this.grant = grant
    return grant
  }

  private createRoute(origin: string): OfficialRelayRoute {
    return {
      origin,
      getAccessGrant: async (signal) => {
        const current = this.grant
        if (current && current.expiresAt > Date.now() + EXPIRY_MARGIN_MS) return current.grant
        const renewed = await this.requestGrant().catch((error: unknown) => {
          // The site answered without a relay. The next check asks again instead of taking it as final.
          if (error instanceof RelayAdmissionError) {
            this.site = undefined
            this.updateKeepAwake()
          }
          throw error
        })
        signal.throwIfAborted()
        // The site moved to another relay: start over with the new address.
        if (renewed.origin !== origin) {
          void this.restart()
          throw new RelayAdmissionError('unavailable')
        }
        return renewed.grant
      },
      invalidateAccessGrant: (grant) => {
        if (this.grant?.grant === grant) this.grant = undefined
      }
    }
  }
}
