import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import type { FetchFunction } from '@ai-sdk/provider-utils'
import { app, clipboard, net, shell } from 'electron'
import semver from 'semver'

import { application } from '@application'
import { maxAccessGrantBytes } from '@cherrystudio/relay-protocol'
import { relayOriginSchema } from '@cherrystudio/remote-protocol'
import { loggerService } from '@logger'
import { providerService } from '@main/data/services/ProviderService'
import { getMachineCode } from '@main/services/cherryCloud/machineCode'
import {
  findZhishuLoginCode,
  isZhishuManaged,
  normalizeZhishuSite,
  ZHISHU_APP_KEY,
  ZHISHU_DEFAULT_SITE,
  ZHISHU_PRESET_PROVIDER_ID,
  ZHISHU_PROVIDER_ID,
  ZHISHU_PROVIDER_NAME
} from '@shared/data/presets/zhishu'
import {
  EMPTY_ZHISHU_BALANCE,
  parseZhishuBalance,
  parseZhishuTopUpInfo
} from '@shared/data/presets/zhishuTopUp'
import { ENDPOINT_TYPE, type EndpointType } from '@shared/data/types/model'
import type { EndpointConfig, Provider } from '@shared/data/types/provider'
import { IpcError } from '@shared/ipc/errors/IpcError'
import { zhishuErrorCodes } from '@shared/ipc/errors/zhishu'
import type {
  ZhishuBalance,
  ZhishuCheckin,
  ZhishuImageKey,
  ZhishuLoginResult,
  ZhishuSetupGift,
  ZhishuSpend,
  ZhishuStatus,
  ZhishuTool,
  ZhishuToolKey,
  ZhishuTopUpInfo,
  ZhishuUpdateInfo
} from '@shared/ipc/schemas/zhishu'

const logger = loggerService.withContext('ZhishuAccountService')

/** A short-lived pass to the relay phones connect through. */
export interface ZhishuRelayGrant {
  origin: string
  grant: string
  expiresAt: number
}

const LOGIN_TIMEOUT_MS = 5 * 60 * 1000
const REQUEST_TIMEOUT_MS = 20_000
const TOOL_KEY_CACHE_MS = 10 * 60 * 1000
const SETUP_GIFT_STATUSES = ['pending', 'available', 'claimed', 'expired'] as const
const NO_CHECKIN: ZhishuCheckin = {
  enabled: false,
  nextDayIn: 0,
  checkedInToday: false,
  streak: 0,
  cycleDay: 1,
  rewards: [],
  todayReward: '',
  blockReason: ''
}
const UNAVAILABLE_SETUP_GIFT: ZhishuSetupGift = { status: 'unavailable', amountDisplay: '', deadline: 0 }
const CALLBACK_PATH = '/callback'

/** Every endpoint the New API preset routes; all of them go to the signed-in site. */
const ZHISHU_ENDPOINTS: EndpointType[] = [
  ENDPOINT_TYPE.OPENAI_CHAT_COMPLETIONS,
  ENDPOINT_TYPE.OPENAI_RESPONSES,
  ENDPOINT_TYPE.ANTHROPIC_MESSAGES,
  ENDPOINT_TYPE.GOOGLE_GENERATE_CONTENT,
  ENDPOINT_TYPE.OPENAI_IMAGE_GENERATION,
  ENDPOINT_TYPE.OPENAI_IMAGE_EDIT
]

type TokenResponse = {
  success?: boolean
  code?: string
  message?: string
  data?: { site?: string; base_url?: string; api_key?: string; user_name?: string; default_model?: string }
}

type PendingLogin = { server: Server; cancel: () => void }

type InstallerUpdateResponse = {
  success?: boolean
  data?: {
    version?: string
    changelog?: string
    file?: { url?: string; size?: number; sha256?: string } | null
  }
}

/** A newer installer offered by the site, with a short-lived download link. */
export type ZhishuInstallerUpdate = {
  version: string
  changelog: string
  url: string
  sha256: string
  size: number
}

/** A crash or uncaught error the app reports to the site (see `ZhishuErrorReportService`). */
export type ZhishuErrorReport = { kind: string; message: string; detail: string }

const SITE_PLATFORMS: Partial<Record<NodeJS.Platform, string>> = { win32: 'windows', darwin: 'macos', linux: 'linux' }

function base64Url(buffer: Buffer): string {
  return buffer.toString('base64url')
}

/** Page shown in the browser after it hands the code back; the user just closes it. */
function callbackPage(title: string, detail: string): string {
  return (
    '<!doctype html><html><head><meta charset="utf-8"><title>智枢工作台</title></head>' +
    '<body style="font-family:system-ui;text-align:center;padding-top:72px">' +
    `<h2>${title}</h2><p style="color:#666">${detail}</p></body></html>`
  )
}

function parseCheckin(data: unknown): ZhishuCheckin {
  const reply = (data ?? {}) as {
    enabled?: boolean
    next_day_in?: number
    checked_in_today?: boolean
    streak?: number
    cycle_day?: number
    rewards?: string[]
    today_reward?: string
    block_reason?: string
  }
  if (!reply.enabled) return NO_CHECKIN
  return {
    enabled: true,
    nextDayIn: reply.next_day_in ?? 0,
    checkedInToday: reply.checked_in_today === true,
    streak: reply.streak ?? 0,
    cycleDay: reply.cycle_day ?? 1,
    rewards: reply.rewards ?? [],
    todayReward: reply.today_reward ?? '',
    blockReason: reply.block_reason ?? ''
  }
}

/**
 * The Zhishu account: browser sign-in against the user's site (PKCE + a loopback callback),
 * and the single `zhishu` provider row that stores the account. The row is the source of
 * truth — signed in means it is enabled and holds an enabled key.
 */
export class ZhishuAccountService {
  private pending: PendingLogin | null = null
  private keyCheck: Promise<unknown> | null = null
  /** Told after every sign-in and sign-out. */
  onAccountChange?: () => void
  /** Per-tool keys belong to the signed-in account, so sign-in and sign-out drop them. */
  private toolKeys = new Map<ZhishuTool, Promise<ZhishuToolKey>>()

  getStatus(): ZhishuStatus {
    const provider = this.findProvider()
    const ownSite = this.ownSite(provider)
    return {
      managed: isZhishuManaged(),
      loggedIn: this.isLoggedIn(provider),
      site: ownSite ?? ZHISHU_DEFAULT_SITE,
      siteKnown: ownSite !== null,
      userName: provider?.settings?.oauthUsername ?? ''
    }
  }

  /**
   * The website this computer's account belongs to, remembered after the first sign-in (also once signed out),
   * or null before it. Links for the user go here; one app serves several sites, so never guess the main site.
   */
  ownSite(provider = this.findProvider()): string | null {
    // The website origin is kept in `notes`; the API host may differ (see saveAccount).
    return (
      provider?.settings?.notes || provider?.endpointConfigs?.[ENDPOINT_TYPE.OPENAI_CHAT_COMPLETIONS]?.baseUrl || null
    )
  }

  /** Where and with which key to call the site's relay (`/v1/…`), or null when signed out. */
  getRelayAccess(): { apiHost: string; apiKey: string } | null {
    const status = this.getStatus()
    if (!status.loggedIn) return null
    const apiHost =
      this.findProvider()?.endpointConfigs?.[ENDPOINT_TYPE.OPENAI_CHAT_COMPLETIONS]?.baseUrl ?? status.site
    return { apiHost, apiKey: providerService.resolveApiKey(ZHISHU_PROVIDER_ID).value }
  }

  /** Status after asking the site whether the key still works; a revoked key signs the user out. */
  async verifyStatus(): Promise<ZhishuStatus> {
    const status = this.getStatus()
    if (!status.loggedIn) return status
    const apiHost =
      this.findProvider()?.endpointConfigs?.[ENDPOINT_TYPE.OPENAI_CHAT_COMPLETIONS]?.baseUrl ?? status.site
    let response: Response
    try {
      response = await net.fetch(`${apiHost}/v1/models`, {
        headers: { Authorization: `Bearer ${providerService.resolveApiKey(ZHISHU_PROVIDER_ID).value}` },
        signal: AbortSignal.timeout(10_000)
      })
    } catch {
      // Offline or the site is down: keep the account, requests will show their own errors.
      return status
    }
    if (response.status !== 401) return status
    logger.info('Zhishu key was revoked on the site, signing out')
    const signedOut = this.logout()
    application.get('IpcApiService').broadcast('zhishu.signed_out', signedOut)
    return signedOut
  }

  /** The provider fetch for the Zhishu row: a 401 from the site may mean the key was revoked, so it is checked. */
  watchFetch(fetchImpl: FetchFunction): FetchFunction {
    return async (input, init) => {
      const response = await fetchImpl(input, init)
      if (response.status === 401) {
        // The request may have carried a tool key (painting uses the image key), so drop them too.
        this.forgetToolKeys()
        this.reportUnauthorized()
      }
      return response
    }
  }

  /** Drops the cached tool keys after the site refused one, so the next use asks the site again. */
  forgetToolKeys(): void {
    this.toolKeys.clear()
  }

  /**
   * A request was refused with 401. The site can also pass an upstream 401 through, so the key is checked
   * against the site before signing out; concurrent refusals share one check.
   */
  private reportUnauthorized(): void {
    if (this.keyCheck) return
    this.keyCheck = this.verifyStatus()
      .catch((error: unknown) => logger.warn('Checking the Zhishu key failed', error as Error))
      .finally(() => {
        this.keyCheck = null
      })
  }

  async login(siteInput: string): Promise<ZhishuLoginResult> {
    const site = normalizeZhishuSite(siteInput)
    if (!site) throw new IpcError(zhishuErrorCodes.INVALID_SITE, 'Invalid site address')
    this.cancelLogin()

    const verifier = base64Url(randomBytes(32))
    const challenge = base64Url(createHash('sha256').update(verifier).digest())
    const state = base64Url(randomBytes(16))
    const { redirectUri, code } = await this.waitForBrowser(site, state, challenge)
    return this.finishSignIn(site, '/api/desktop/token', { code, code_verifier: verifier, redirect_uri: redirectUri })
  }

  /** In-app sign-in with the account name (or email) and password; two-step accounts are sent to the browser. */
  async passwordLogin(siteInput: string, username: string, password: string): Promise<ZhishuLoginResult> {
    const site = normalizeZhishuSite(siteInput)
    if (!site) throw new IpcError(zhishuErrorCodes.INVALID_SITE, 'Invalid site address')
    this.cancelLogin()
    return this.finishSignIn(site, '/api/desktop/password-login', { username: username.trim(), password })
  }

  /**
   * Sign-in with a login code copied on the website's 工作台 page. Every code goes to the main site, which hands
   * another site's code on to that site; the answer names the account's own site, and later requests go there.
   */
  async codeLogin(codeInput: string): Promise<ZhishuLoginResult> {
    const code = findZhishuLoginCode(codeInput)
    if (!code) throw new IpcError(zhishuErrorCodes.INVALID_LOGIN_CODE, 'Not a login code')
    this.cancelLogin()
    return this.finishSignIn(ZHISHU_DEFAULT_SITE, '/api/desktop/code-login', { code })
  }

  /** The login code the user copied on the website, so the login page can sign in when the app is opened. */
  async readLoginCode(): Promise<string> {
    if (this.getStatus().loggedIn) return ''
    return findZhishuLoginCode(await clipboard.readText()) ?? ''
  }

  /** Asks the site for the account's key and stores the account. */
  private async finishSignIn(site: string, path: string, body: Record<string, string>): Promise<ZhishuLoginResult> {
    let result: TokenResponse
    try {
      const response = await net.fetch(`${site}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
      if (response.status === 429) throw new IpcError(zhishuErrorCodes.TOO_MANY_ATTEMPTS, 'Too many attempts')
      result = (await response.json()) as TokenResponse
    } catch (error) {
      if (error instanceof IpcError) throw error
      logger.warn('Zhishu sign-in request failed', error as Error)
      throw new IpcError(zhishuErrorCodes.NETWORK, 'Could not reach the site')
    }
    const apiKey = result.data?.api_key
    if (!result.success || !apiKey) {
      const code =
        result.code === 'two_factor_required' ? zhishuErrorCodes.TWO_FACTOR_REQUIRED : zhishuErrorCodes.REJECTED
      throw new IpcError(code, result.message || 'The site refused the sign-in')
    }

    // The site answers with its own website origin and API address; they can differ from what was typed.
    const website = normalizeZhishuSite(result.data?.site ?? '') ?? site
    const apiHost = normalizeZhishuSite(result.data?.base_url ?? '') ?? website
    this.saveAccount(website, apiHost, apiKey, result.data?.user_name ?? '')
    this.onAccountChange?.()
    logger.info('Signed in to Zhishu', { site: website, via: path })
    return { status: this.getStatus(), defaultModel: result.data?.default_model ?? '' }
  }

  cancelLogin(): void {
    this.pending?.cancel()
    this.pending = null
  }

  /** Drops the key and disables the provider; the site address stays for the next sign-in. */
  logout(): ZhishuStatus {
    this.toolKeys.clear()
    if (this.findProvider()) {
      providerService.replaceApiKeys(ZHISHU_PROVIDER_ID, [])
      providerService.update(ZHISHU_PROVIDER_ID, { isEnabled: false })
    }
    this.onAccountChange?.()
    return this.getStatus()
  }

  /**
   * Compares this build with the version listed for the app on the user's site. Before the first sign-in it asks
   * the main site but gives no page to open: the user goes back to the site they downloaded the app from.
   */
  async checkUpdate(): Promise<ZhishuUpdateInfo> {
    const { site, siteKnown } = this.getStatus()
    const current = app.getVersion()
    const info: ZhishuUpdateInfo = {
      current,
      latest: '',
      updateAvailable: false,
      changelog: '',
      pageUrl: siteKnown ? `${site}/apps/${ZHISHU_APP_KEY}` : ''
    }
    try {
      const response = await net.fetch(`${site}/api/apps/${ZHISHU_APP_KEY}`, { signal: AbortSignal.timeout(10_000) })
      const result = (await response.json()) as { success?: boolean; data?: { version?: string } }
      const latest = result.success ? String(result.data?.version ?? '').trim() : ''
      info.latest = latest
      info.updateAvailable = Boolean(semver.valid(latest) && semver.valid(current) && semver.gt(latest, current))
      if (!info.updateAvailable) return info
      const history = await net.fetch(`${site}/api/apps/${ZHISHU_APP_KEY}/versions`, {
        signal: AbortSignal.timeout(10_000)
      })
      const versions = (await history.json()) as { data?: { items?: { version?: string; changelog?: string }[] } }
      info.changelog = versions.data?.items?.find((item) => item.version === latest)?.changelog ?? ''
    } catch (error) {
      logger.warn('Zhishu update check failed', error as Error)
    }
    return info
  }

  /**
   * The site's newest Windows installer of this app, when it is newer than this build and carries a SHA-256 to
   * verify the download with. Asked with the account key: the site signs a short-lived download link.
   */
  async getInstallerUpdate(): Promise<ZhishuInstallerUpdate | null> {
    const status = this.getStatus()
    if (!status.loggedIn) return null
    const current = app.getVersion()
    // The public version check comes first, so the site only signs a link (and counts a download) when it is newer.
    if (!(await this.checkUpdate()).updateAvailable) return null
    try {
      const response = await net.fetch(`${status.site}/api/apps/connect/update`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${providerService.resolveApiKey(ZHISHU_PROVIDER_ID).value}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          app_key: ZHISHU_APP_KEY,
          platform: process.arch === 'arm64' ? 'windows_arm64' : 'windows_x64',
          current
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
      if (response.status === 401) {
        this.reportUnauthorized()
        return null
      }
      const result = (await response.json()) as InstallerUpdateResponse
      const version = String(result.data?.version ?? '').trim()
      const file = result.data?.file
      const sha256 = String(file?.sha256 ?? '').toLowerCase()
      if (!result.success || !file?.url || !/^[0-9a-f]{64}$/.test(sha256)) return null
      if (!semver.valid(version) || !semver.valid(current) || !semver.gt(version, current)) return null
      // Sites without object storage answer with a site-relative link.
      const url = new URL(file.url, status.site).toString()
      return { version, changelog: result.data?.changelog ?? '', url, sha256, size: file.size ?? 0 }
    } catch (error) {
      logger.warn('Zhishu installer update check failed', error as Error)
      return null
    }
  }

  /**
   * What the account can still spend, its image vouchers and the models paid with them, formatted by the site
   * (team members see the main account's wallet).
   */
  async getBalance(): Promise<ZhishuBalance> {
    const status = this.getStatus()
    if (!status.loggedIn) return EMPTY_ZHISHU_BALANCE
    try {
      const response = await net.fetch(`${status.site}/api/apps/connect/balance`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${providerService.resolveApiKey(ZHISHU_PROVIDER_ID).value}` },
        signal: AbortSignal.timeout(10_000)
      })
      if (response.status === 401) {
        this.reportUnauthorized()
        return EMPTY_ZHISHU_BALANCE
      }
      const result = (await response.json()) as { success?: boolean; data?: unknown }
      if (!result.success) return EMPTY_ZHISHU_BALANCE
      return parseZhishuBalance(result.data)
    } catch (error) {
      logger.warn('Reading the Zhishu balance failed', error as Error)
      return EMPTY_ZHISHU_BALANCE
    }
  }

  /** The site's top-up packages and payment methods (only the workbench's own sign-in key may top up). */
  async getTopUpInfo(): Promise<ZhishuTopUpInfo> {
    return parseZhishuTopUpInfo(await this.requestAccount('GET', '/api/apps/connect/topup/info'))
  }

  /**
   * Today's check-in; `enabled: false` when the site has none, is too old for it or refuses this account. Throws when
   * the site can't be reached, so what is shown stays until it answers.
   */
  async getCheckin(): Promise<ZhishuCheckin> {
    try {
      return parseCheckin(await this.requestAccount('GET', '/api/apps/connect/checkin'))
    } catch (error) {
      logger.warn('Reading the Zhishu check-in failed', error as Error)
      const code = error instanceof IpcError ? error.code : ''
      if (code === zhishuErrorCodes.UNSUPPORTED || code === zhishuErrorCodes.REJECTED) return NO_CHECKIN
      throw error
    }
  }

  /** Checks in for today with the same device key as the setup gift; the site's refusal is thrown as its message. */
  async checkIn(): Promise<ZhishuCheckin> {
    const deviceKey = await this.giftDeviceKey()
    return parseCheckin(
      await this.requestAccount('POST', '/api/apps/connect/checkin', deviceKey ? { device_key: deviceKey } : {})
    )
  }

  /** A pass to the site's phone relay; null when the site has none, is too old for it or refuses this account. */
  async getRelayGrant(): Promise<ZhishuRelayGrant | null> {
    let data: unknown
    try {
      data = await this.requestAccount('POST', '/api/apps/connect/relay-grant')
    } catch (error) {
      const code = error instanceof IpcError ? error.code : ''
      if (code === zhishuErrorCodes.UNSUPPORTED || code === zhishuErrorCodes.REJECTED) return null
      throw error
    }
    const reply = (data ?? {}) as { enabled?: boolean; origin?: string; grant?: string; expires_at?: string }
    if (!reply.enabled) return null
    const origin = relayOriginSchema.safeParse(reply.origin)
    const grant = reply.grant ?? ''
    const expiresAt = Date.parse(reply.expires_at ?? '')
    const validGrant = grant.length <= maxAccessGrantBytes && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(grant)
    // Not compared with this computer's clock, which may be wrong; the relay judges the time.
    if (!origin.success || !validGrant || Number.isNaN(expiresAt)) {
      logger.warn('The Zhishu site sent an unusable relay grant')
      throw new IpcError(zhishuErrorCodes.NETWORK, '')
    }
    return { origin: origin.data, grant, expiresAt }
  }

  /**
   * One call with the account key; returns the reply's `data`. Failures are thrown as error codes the
   * caller words itself; only the site's own refusal text travels in the message (REJECTED), empty when it gave none.
   */
  private async requestAccount(method: 'GET' | 'POST', path: string, body?: Record<string, string>): Promise<unknown> {
    const status = this.getStatus()
    if (!status.loggedIn) throw new IpcError(zhishuErrorCodes.SIGNED_OUT, '')
    let response: Response
    try {
      response = await net.fetch(`${status.site}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${providerService.resolveApiKey(ZHISHU_PROVIDER_ID).value}`,
          ...(body ? { 'Content-Type': 'application/json' } : {})
        },
        body: body ? JSON.stringify(body) : undefined,
        // Older sites let a 404 be cached for a week, which would hide the feature after the site has it.
        cache: 'no-store',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
    } catch (error) {
      logger.warn(`Zhishu account request failed: ${path}`, error as Error)
      throw new IpcError(zhishuErrorCodes.NETWORK, '')
    }
    if (response.status === 401) this.reportUnauthorized()
    if (response.status === 429) throw new IpcError(zhishuErrorCodes.TOO_MANY_ATTEMPTS, '')
    // An older site without these endpoints answers 404 with a page, not JSON.
    if (response.status === 404) throw new IpcError(zhishuErrorCodes.UNSUPPORTED, '')
    // The site itself failed: not a refusal, so the caller may try again.
    if (response.status >= 500) throw new IpcError(zhishuErrorCodes.NETWORK, '')
    // The API answers { success, message, data }; a refused key is answered { error: { message } }.
    let result: { success?: boolean; message?: string; data?: unknown; error?: { message?: string } }
    try {
      result = await response.json()
    } catch (error) {
      logger.warn(`Zhishu account reply was not JSON: ${path} (HTTP ${response.status})`, error as Error)
      throw new IpcError(zhishuErrorCodes.NETWORK, '')
    }
    if (!result.success) {
      throw new IpcError(zhishuErrorCodes.REJECTED, result.message || result.error?.message || '')
    }
    return result.data
  }

  /** The site's one-click setup gift for this account; `unavailable` when it can't be read. */
  async getSetupGift(): Promise<ZhishuSetupGift> {
    try {
      return (await this.requestSetupGift('/api/apps/connect/setup-gift')) ?? UNAVAILABLE_SETUP_GIFT
    } catch (error) {
      logger.warn('Reading the Zhishu setup gift failed', error as Error)
      return UNAVAILABLE_SETUP_GIFT
    }
  }

  /** Claims the gift; the site's refusal (already claimed, expired, setup not done) is thrown as its message. */
  async claimSetupGift(): Promise<ZhishuSetupGift> {
    const gift = await this.requestSetupGift('/api/apps/connect/setup-gift/claim', {
      device_key: await this.giftDeviceKey()
    })
    if (!gift) throw new IpcError(zhishuErrorCodes.NETWORK, 'Could not reach the site')
    return gift
  }

  /**
   * The device key the site needs before it grants a gift (`fp:` + SHA-256 hex). It comes from the system's machine
   * ID, so it survives reinstalling the app and switching accounts; undefined when the system has none.
   */
  private async giftDeviceKey(): Promise<string | undefined> {
    try {
      const machineCode = await getMachineCode()
      // Hashed again so the site never holds the code that identifies this computer to Cherry Cloud.
      return `fp:${createHash('sha256').update(`zhishu:gift-device:v1:${machineCode}`).digest('hex')}`
    } catch (error) {
      logger.warn('No machine ID for the Zhishu setup gift', error as Error)
      return undefined
    }
  }

  /** With a `claim` body the site's refusal is thrown as its message; a plain read returns null instead. */
  private async requestSetupGift(path: string, claim?: { device_key?: string }): Promise<ZhishuSetupGift | null> {
    const status = this.getStatus()
    if (!status.loggedIn) return null
    const response = await net.fetch(`${status.site}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${providerService.resolveApiKey(ZHISHU_PROVIDER_ID).value}`,
        ...(claim ? { 'Content-Type': 'application/json' } : {})
      },
      body: claim ? JSON.stringify(claim) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
    if (response.status === 401) {
      this.reportUnauthorized()
      return null
    }
    const result = (await response.json()) as {
      success?: boolean
      message?: string
      data?: { status?: string; amount_display?: string; deadline?: number }
    }
    if (!result.success) {
      if (claim) throw new IpcError(zhishuErrorCodes.REJECTED, result.message || 'The site refused the claim')
      return null
    }
    const giftStatus = SETUP_GIFT_STATUSES.find((value) => value === result.data?.status)
    if (!giftStatus) return null
    return { status: giftStatus, amountDisplay: result.data?.amount_display ?? '', deadline: result.data?.deadline ?? 0 }
  }

  /**
   * Sends a crash or uncaught error to the site, where the admin sees it under this app.
   * @returns false when signed out (nothing sent); throws when the site does not take it.
   */
  async reportError(report: ZhishuErrorReport): Promise<boolean> {
    const status = this.getStatus()
    if (!status.loggedIn) return false
    const response = await net.fetch(`${status.site}/api/apps/connect/error-report`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${providerService.resolveApiKey(ZHISHU_PROVIDER_ID).value}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        app_key: ZHISHU_APP_KEY,
        version: app.getVersion(),
        platform: `${SITE_PLATFORMS[process.platform] ?? process.platform}_${process.arch}`,
        ...report
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
    // An older site without the endpoint answers 404: not taken, so a saved crash report is kept.
    if (!response.ok) throw new Error(`The site did not take the error report: HTTP ${response.status}`)
    return true
  }

  /** What the account spent today and this month, formatted by the site. */
  async getSpend(): Promise<ZhishuSpend> {
    const status = this.getStatus()
    if (!status.loggedIn) return { today: '', month: '' }
    try {
      const response = await net.fetch(`${status.site}/api/apps/connect/spend`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${providerService.resolveApiKey(ZHISHU_PROVIDER_ID).value}` },
        signal: AbortSignal.timeout(10_000)
      })
      if (response.status === 401) {
        this.reportUnauthorized()
        return { today: '', month: '' }
      }
      const result = (await response.json()) as { success?: boolean; data?: { today?: string; month?: string } }
      if (!result.success) return { today: '', month: '' }
      return { today: result.data?.today ?? '', month: result.data?.month ?? '' }
    } catch (error) {
      logger.warn('Reading the Zhishu spend failed', error as Error)
      return { today: '', month: '' }
    }
  }

  /** A key for the site's image models (the site creates it once and reuses it), asked with the account key. */
  async getImageKey(): Promise<ZhishuImageKey> {
    const status = this.getStatus()
    if (!status.loggedIn) throw new IpcError(zhishuErrorCodes.REJECTED, 'Not signed in')
    let result: { success?: boolean; message?: string; data?: { api_key?: string; base_url?: string; model?: string } }
    try {
      const response = await net.fetch(`${status.site}/api/apps/connect/image-key`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${providerService.resolveApiKey(ZHISHU_PROVIDER_ID).value}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
      if (response.status === 401) this.reportUnauthorized()
      result = await response.json()
    } catch (error) {
      logger.warn('Getting the Zhishu image key failed', error as Error)
      throw new IpcError(zhishuErrorCodes.NETWORK, 'Could not reach the site')
    }
    const apiKey = result.data?.api_key
    if (!result.success || !apiKey) throw new IpcError(zhishuErrorCodes.REJECTED, result.message || 'The site refused')
    return { apiKey, baseUrl: result.data?.base_url ?? `${status.site}/v1`, model: result.data?.model ?? '' }
  }

  /**
   * The site's own key for a code tool — the one its one-click setup writes — so the site counts each
   * tool's spend apart from chat. Asked with the account key; concurrent and repeated asks share one request.
   */
  getToolKey(tool: ZhishuTool): Promise<ZhishuToolKey> {
    const cached = this.toolKeys.get(tool)
    if (cached) return cached
    const request = this.requestToolKey(tool)
    this.toolKeys.set(tool, request)
    const forget = () => {
      if (this.toolKeys.get(tool) === request) this.toolKeys.delete(tool)
    }
    // Asked again after a while, so a key deleted or disabled on the site is not written for long.
    void request.then(() => setTimeout(forget, TOOL_KEY_CACHE_MS).unref(), forget)
    return request
  }

  private async requestToolKey(tool: ZhishuTool): Promise<ZhishuToolKey> {
    const status = this.getStatus()
    if (!status.loggedIn) throw new IpcError(zhishuErrorCodes.REJECTED, 'Not signed in')
    let result: {
      success?: boolean
      message?: string
      data?: { api_key?: string; base_url?: string; model?: string; models?: string[]; roles?: ZhishuToolKey['roles'] }
    }
    try {
      const response = await net.fetch(`${status.site}/api/apps/connect/tool-key`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${providerService.resolveApiKey(ZHISHU_PROVIDER_ID).value}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ tool }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
      if (response.status === 401) this.reportUnauthorized()
      result = await response.json()
    } catch (error) {
      logger.warn('Getting the Zhishu tool key failed', error as Error)
      throw new IpcError(zhishuErrorCodes.NETWORK, 'Could not reach the site')
    }
    const data = result.data
    if (!result.success || !data?.api_key) {
      throw new IpcError(zhishuErrorCodes.REJECTED, result.message || 'The site refused')
    }
    return {
      apiKey: data.api_key,
      baseUrl: data.base_url ?? `${status.site}/v1`,
      model: data.model ?? '',
      models: data.models ?? [],
      ...(data.roles ? { roles: data.roles } : {})
    }
  }

  private findProvider(): Provider | null {
    try {
      return providerService.getByProviderId(ZHISHU_PROVIDER_ID)
    } catch {
      return null
    }
  }

  private isLoggedIn(provider: Provider | null): boolean {
    return Boolean(provider?.isEnabled && provider.apiKeys.some((key) => key.isEnabled))
  }

  /** Opens the site's authorize page and resolves with the code the browser hands back. */
  private waitForBrowser(
    site: string,
    state: string,
    challenge: string
  ): Promise<{ redirectUri: string; code: string }> {
    return new Promise((resolve, reject) => {
      let redirectUri = ''
      let settled = false
      const server = createServer((req, res) => {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1')
        if (url.pathname !== CALLBACK_PATH || url.searchParams.get('state') !== state) {
          res.writeHead(404).end()
          return
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        const code = url.searchParams.get('code')
        if (url.searchParams.get('error') || !code) {
          res.end(callbackPage('已取消登录', '可以关掉这个页面，回到智枢工作台。'))
          finish(() => reject(new IpcError(zhishuErrorCodes.LOGIN_CANCELLED, 'Sign-in cancelled')))
          return
        }
        res.end(callbackPage('登录成功', '可以关掉这个页面，回到智枢工作台。'))
        finish(() => resolve({ redirectUri, code }))
      })
      const timer = setTimeout(
        () => finish(() => reject(new IpcError(zhishuErrorCodes.LOGIN_TIMEOUT, 'Sign-in timed out'))),
        LOGIN_TIMEOUT_MS
      )
      const finish = (settle: () => void) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        server.close()
        if (this.pending?.server === server) this.pending = null
        settle()
      }
      this.pending = {
        server,
        cancel: () => finish(() => reject(new IpcError(zhishuErrorCodes.LOGIN_CANCELLED, 'Sign-in cancelled')))
      }
      server.once('error', (error) => {
        logger.warn('Zhishu callback server failed', error)
        finish(() => reject(new IpcError(zhishuErrorCodes.NETWORK, 'Could not start the sign-in callback')))
      })
      // Port 0: the system picks a free port; the site only accepts loopback addresses.
      server.listen(0, '127.0.0.1', () => {
        const { port } = server.address() as AddressInfo
        redirectUri = `http://127.0.0.1:${port}${CALLBACK_PATH}`
        const authorizeUrl = new URL(`${site}/desktop/authorize`)
        authorizeUrl.searchParams.set('redirect_uri', redirectUri)
        authorizeUrl.searchParams.set('state', state)
        authorizeUrl.searchParams.set('code_challenge', challenge)
        authorizeUrl.searchParams.set('code_challenge_method', 'S256')
        shell.openExternal(authorizeUrl.toString()).catch((error: unknown) => {
          logger.warn('Failed to open the browser for Zhishu sign-in', error as Error)
          finish(() => reject(new IpcError(zhishuErrorCodes.BROWSER_UNAVAILABLE, 'Could not open the browser')))
        })
      })
    })
  }

  private saveAccount(website: string, apiHost: string, apiKey: string, userName: string): void {
    const endpointConfigs: Partial<Record<EndpointType, EndpointConfig>> = Object.fromEntries(
      ZHISHU_ENDPOINTS.map((endpoint) => [endpoint, { baseUrl: apiHost }])
    )
    // The provider row is the account: the website origin goes in `notes`, the user name in `oauthUsername`.
    const providerSettings = { oauthUsername: userName, isAuthed: true, notes: website }
    const apiKeys = [{ id: randomUUID(), key: apiKey, isEnabled: true }]
    this.toolKeys.clear()
    if (this.findProvider()) {
      providerService.update(ZHISHU_PROVIDER_ID, { name: ZHISHU_PROVIDER_NAME, endpointConfigs, providerSettings })
      providerService.replaceApiKeys(ZHISHU_PROVIDER_ID, apiKeys)
    } else {
      providerService.create({
        providerId: ZHISHU_PROVIDER_ID,
        presetProviderId: ZHISHU_PRESET_PROVIDER_ID,
        name: ZHISHU_PROVIDER_NAME,
        endpointConfigs,
        defaultChatEndpoint: ENDPOINT_TYPE.OPENAI_CHAT_COMPLETIONS,
        apiKeys,
        authConfig: { type: 'api-key' },
        providerSettings
      })
    }
    providerService.update(ZHISHU_PROVIDER_ID, { isEnabled: true })
  }
}

export const zhishuAccountService = new ZhishuAccountService()
