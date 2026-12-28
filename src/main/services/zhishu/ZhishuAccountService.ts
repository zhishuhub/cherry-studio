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
import { parseZhishuBalance, parseZhishuTopUpInfo } from '@shared/data/presets/zhishuTopUp'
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
import { ZHISHU_MODEL_BUSY_MESSAGE, ZHISHU_SPEND_LIMIT_MESSAGE } from '@shared/utils/zhishuSiteError'

import { bumpZhishuAccountEpoch, zhishuAccountEpoch } from './zhishuAccountEpoch'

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
/** Codex waits for this answer to start, and runs fine without it. */
const WEB_SOCKET_CHECK_TIMEOUT_MS = 5_000
/** The site counts these questions per network, in the same budget as browser sign-ins, so they must stay few. */
const LIMIT_RECHECK_MS = 5 * 60 * 1000
/** Long enough not to stand in the way of topping up; the site may give the gift tomorrow or on another network. */
const GIFT_REFUSED_MS = 6 * 60 * 60 * 1000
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

/** A refusal in the app's own words, shaped so the OpenAI, Claude and Gemini clients all read its message. */
function refusal(code: 401 | 403, message: string): Response {
  const error =
    code === 403
      ? { type: 'permission_error', status: 'PERMISSION_DENIED', code, message }
      : { type: 'authentication_error', status: 'UNAUTHENTICATED', code, message }
  return new Response(JSON.stringify({ type: 'error', error }), {
    status: code,
    headers: { 'Content-Type': 'application/json' }
  })
}

/** What a refused request answered, for whoever reads the error's details. */
async function refusalText(response: Response): Promise<string> {
  const body = await response.text().catch(() => '')
  try {
    const reply = JSON.parse(body) as { message?: string; error?: { message?: string } } | null
    return reply?.error?.message ?? reply?.message ?? ''
  } catch {
    return body
  }
}

/**
 * The Zhishu account: browser sign-in against the user's site (PKCE + a loopback callback),
 * and the single `zhishu` provider row that stores the account. The row is the source of
 * truth — signed in means it is enabled and holds an enabled key.
 */
export class ZhishuAccountService {
  private pending: PendingLogin | null = null
  private keyCheck: Promise<boolean> | null = null
  /** The site refuses the key only because its spending limit is used up; see `verifyStatus`. */
  private spendLimitReached = false
  /** Until then a refused key is taken to be over its limit still, without asking the site why. */
  private limitKnownUntil = 0
  /** Until then the gift is not offered: the site would not give it, yet goes on listing it as available. */
  private giftRefusedUntil = 0
  /** Told after every sign-in and sign-out. */
  onAccountChange?: () => void
  /** Per-tool keys belong to the signed-in account, so sign-in and sign-out drop them. */
  private toolKeys = new Map<ZhishuTool, Promise<ZhishuToolKey>>()

  getStatus(): ZhishuStatus {
    const provider = this.findProvider()
    const ownSite = this.ownSite(provider)
    const loggedIn = this.isLoggedIn(provider)
    return {
      managed: isZhishuManaged(),
      loggedIn,
      site: ownSite ?? ZHISHU_DEFAULT_SITE,
      siteKnown: ownSite !== null,
      userName: provider?.settings?.oauthUsername ?? '',
      spendLimitReached: loggedIn && this.spendLimitReached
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

  /**
   * Status after asking the site whether the key still works. A revoked key signs the user out. A key whose spending
   * limit is used up is refused the same way but keeps the account: signing in again would bring back the same key, and
   * the chats on this computer must stay readable meanwhile.
   */
  async verifyStatus(): Promise<ZhishuStatus> {
    await this.verifyKey()
    return this.getStatus()
  }

  /** Does the asking for `verifyStatus`. True only when the site has just accepted the key of the account in use. */
  private async verifyKey(): Promise<boolean> {
    const access = this.getRelayAccess()
    if (!access) return false
    const epoch = zhishuAccountEpoch()
    let limitReached: boolean
    try {
      const response = await net.fetch(`${access.apiHost}/v1/models`, {
        headers: { Authorization: `Bearer ${access.apiKey}` },
        // An old answer would let a revoked key pass for a busy model.
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000)
      })
      // The question below goes to the site of the account in use now, which another account's key must not reach.
      if (zhishuAccountEpoch() !== epoch) return false
      if (response.status !== 401) {
        if (response.ok) this.setSpendLimitReached(false)
        return response.ok
      }
      limitReached = await this.isSpendLimitReached(access.apiKey)
    } catch (error) {
      // Offline or the site is down: keep the account, requests will show their own errors.
      logger.warn('Could not check the Zhishu key', error as Error)
      return false
    }
    // Someone signed in or out while the site was answering: its refusal is not about the account in use now.
    if (zhishuAccountEpoch() !== epoch) return false
    if (limitReached) {
      logger.info('The spending limit of the Zhishu key is used up')
      this.setSpendLimitReached(true)
      return false
    }
    logger.info('Zhishu key was revoked on the site, signing out')
    application.get('IpcApiService').broadcast('zhishu.signed_out', this.logout())
    return false
  }

  /**
   * Whether a refused key only used up its spending limit; the site keeps answering this one question for such a key.
   * Throws when the site gives no answer, so the account is not dropped on a guess.
   */
  private async isSpendLimitReached(apiKey: string): Promise<boolean> {
    if (this.spendLimitReached && Date.now() < this.limitKnownUntil) return true
    const response = await net.fetch(`${this.getStatus().site}/api/usage/token/`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000)
    })
    if (response.status === 429 || response.status >= 500) {
      throw new Error(`The site did not tell the key's limit: HTTP ${response.status}`)
    }
    // 401 and 403: the key or the account itself is no longer good. 404: a site too old to tell.
    if (!response.ok) return false
    const { data } = (await response.json()) as { data?: { unlimited_quota?: boolean; total_available?: number } }
    // A site whose database hiccups answers 200 without data.
    if (!data) throw new Error("The site did not tell the key's limit")
    const reached =
      data.unlimited_quota === false && typeof data.total_available === 'number' && data.total_available <= 0
    if (reached) this.limitKnownUntil = Date.now() + LIMIT_RECHECK_MS
    return reached
  }

  private setSpendLimitReached(reached: boolean): void {
    if (this.spendLimitReached === reached) return
    this.spendLimitReached = reached
    application.get('IpcApiService').broadcast('zhishu.status_changed', this.getStatus())
  }

  /**
   * The provider fetch for the Zhishu row: a 401 from the site may mean the key was revoked, so it is checked. When the
   * key only used up its spending limit, or works and just this model refused, the reply says so: the bare "invalid
   * key" would send the user to sign in again for nothing.
   */
  watchFetch(fetchImpl: FetchFunction): FetchFunction {
    return async (input, init) => {
      const response = await fetchImpl(input, init)
      if (response.status !== 401) return response
      // The request may have carried a tool key (painting uses the image key), so drop them too.
      this.forgetToolKeys()
      const keyAccepted = await this.checkKey()
      if (this.getStatus().spendLimitReached) return refusal(403, ZHISHU_SPEND_LIMIT_MESSAGE)
      if (!keyAccepted) return response
      const reason = (await refusalText(response)).trim().slice(0, 300)
      // Still a 401, which no client sends again by itself.
      return refusal(401, reason ? `${ZHISHU_MODEL_BUSY_MESSAGE}（${reason}）` : ZHISHU_MODEL_BUSY_MESSAGE)
    }
  }

  /** Drops the cached tool keys after the site refused one, so the next use asks the site again. */
  forgetToolKeys(): void {
    this.toolKeys.clear()
  }

  /**
   * A request was refused with 401. The site can also pass an upstream 401 through, so the key is checked
   * against the site before signing out; concurrent refusals share one check. Never rejects.
   * @returns whether the site still accepts the key; false also when it could not be asked.
   */
  private checkKey(): Promise<boolean> {
    this.keyCheck ??= this.verifyKey()
      .catch((error: unknown) => {
        logger.warn('Checking the Zhishu key failed', error as Error)
        return false
      })
      .finally(() => {
        this.keyCheck = null
      })
    return this.keyCheck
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
    const result = await this.finishSignIn(ZHISHU_DEFAULT_SITE, '/api/desktop/code-login', { code })
    // Not waited for: the user is signed in, and a slow clipboard must not keep the app from opening.
    void this.clearUsedLoginCode(code)
    return result
  }

  /** A used code left on the clipboard would be tried again by the login page after the next sign-out. */
  private async clearUsedLoginCode(code: string): Promise<void> {
    try {
      if (findZhishuLoginCode(await clipboard.readText()) === code) await clipboard.writeText('')
    } catch (error) {
      logger.warn('Clearing the used login code failed', error as Error)
    }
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
    bumpZhishuAccountEpoch()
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
    this.spendLimitReached = false
    this.giftRefusedUntil = 0
    if (this.findProvider()) {
      providerService.replaceApiKeys(ZHISHU_PROVIDER_ID, [])
      providerService.update(ZHISHU_PROVIDER_ID, { isEnabled: false })
    }
    bumpZhishuAccountEpoch()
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
        void this.checkKey()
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
   * (team members see the main account's wallet). Empty when signed out or the site won't tell; throws when it can't be
   * reached, so the balance shown stays until it answers.
   */
  async getBalance(): Promise<ZhishuBalance> {
    return parseZhishuBalance(await this.readAccount('/api/apps/connect/balance'))
  }

  /** An account read for display: undefined when signed out, on a site too old for it, or refused by the site. */
  private async readAccount(path: string): Promise<unknown> {
    if (!this.getStatus().loggedIn) return undefined
    try {
      return await this.requestAccount('POST', path)
    } catch (error) {
      const code = error instanceof IpcError ? error.code : ''
      if (code === zhishuErrorCodes.UNSUPPORTED || code === zhishuErrorCodes.REJECTED) return undefined
      throw error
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
      if (
        code === zhishuErrorCodes.UNSUPPORTED ||
        code === zhishuErrorCodes.REJECTED ||
        code === zhishuErrorCodes.SIGNED_OUT
      )
        return null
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
   * caller words itself; only the site's own refusal text travels in the message (REJECTED), empty when it gave none,
   * and a used-up spending limit (SIGNED_OUT), which is no sign-out for the user.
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
    if (response.status === 401) {
      await this.checkKey()
      const message = this.getStatus().spendLimitReached ? ZHISHU_SPEND_LIMIT_MESSAGE : ''
      throw new IpcError(zhishuErrorCodes.SIGNED_OUT, message)
    }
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
    // The key works again: the user raised the limit on the site and came back.
    this.setSpendLimitReached(false)
    return result.data
  }

  /** The site's one-click setup gift for this account; `unavailable` when it can't be read or was just refused. */
  async getSetupGift(): Promise<ZhishuSetupGift> {
    if (Date.now() < this.giftRefusedUntil) return UNAVAILABLE_SETUP_GIFT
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
      void this.checkKey()
      return null
    }
    const result = (await response.json()) as {
      success?: boolean
      message?: string
      data?: { status?: string; amount_display?: string; deadline?: number }
    }
    if (!result.success) {
      if (!claim) return null
      this.giftRefusedUntil = Date.now() + GIFT_REFUSED_MS
      throw new IpcError(zhishuErrorCodes.REJECTED, result.message || 'The site refused the claim')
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

  /** What the account spent today and this month, formatted by the site; blank and failing like `getBalance`. */
  async getSpend(): Promise<ZhishuSpend> {
    const reply = ((await this.readAccount('/api/apps/connect/spend')) ?? {}) as { today?: string; month?: string }
    return { today: reply.today ?? '', month: reply.month ?? '' }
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
      if (response.status === 401) await this.checkKey()
      result = await response.json()
    } catch (error) {
      logger.warn('Getting the Zhishu image key failed', error as Error)
      throw new IpcError(zhishuErrorCodes.NETWORK, 'Could not reach the site')
    }
    const apiKey = result.data?.api_key
    if (!result.success || !apiKey) throw this.keyRefusal(result.message)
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
    const webSocket = tool === 'codex' && this.offersWebSocket(status.site)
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
      if (response.status === 401) await this.checkKey()
      result = await response.json()
    } catch (error) {
      logger.warn('Getting the Zhishu tool key failed', error as Error)
      throw new IpcError(zhishuErrorCodes.NETWORK, 'Could not reach the site')
    }
    const data = result.data
    if (!result.success || !data?.api_key) throw this.keyRefusal(result.message)
    return {
      apiKey: data.api_key,
      baseUrl: data.base_url ?? `${status.site}/v1`,
      model: data.model ?? '',
      models: data.models ?? [],
      ...(data.roles ? { roles: data.roles } : {}),
      ...((await webSocket) ? { responsesWebSocket: true } : {})
    }
  }

  /** Whether the site takes Codex over WebSocket from everyone, read where its one-click setup reads it. Never rejects. */
  private async offersWebSocket(site: string): Promise<boolean> {
    try {
      const response = await net.fetch(`${site}/api/status`, {
        signal: AbortSignal.timeout(WEB_SOCKET_CHECK_TIMEOUT_MS)
      })
      const result = (await response.json()) as { data?: { responses_websocket?: boolean } }
      return result.data?.responses_websocket === true
    } catch (error) {
      logger.warn('Asking whether the site takes WebSocket failed', error as Error)
      return false
    }
  }

  /** Why the site gave no image or tool key; a used-up spending limit is named, the site only calls the key invalid. */
  private keyRefusal(message?: string): IpcError {
    const text = this.getStatus().spendLimitReached ? ZHISHU_SPEND_LIMIT_MESSAGE : message || 'The site refused'
    return new IpcError(zhishuErrorCodes.REJECTED, text)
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
    this.spendLimitReached = false
    this.giftRefusedUntil = 0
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
