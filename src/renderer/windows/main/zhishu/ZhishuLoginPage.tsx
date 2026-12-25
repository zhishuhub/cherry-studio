import { ClipboardPaste, KeyRound, LogIn } from 'lucide-react'
import type { FormEvent } from 'react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Input } from '@cherrystudio/ui'
import { loggerService } from '@logger'
import AppLogo from '@renderer/assets/images/logo.png'
import { WindowControls } from '@renderer/components/WindowControls'
import { ipcApi } from '@renderer/ipc'
import { useZhishuAccount } from '@renderer/pages/settings/ZhishuSettings'
import { openExternalWebsite } from '@renderer/services/website'
import { isWin } from '@renderer/utils/platform'
import { normalizeZhishuSite } from '@shared/data/presets/zhishu'
import { IpcError } from '@shared/ipc/errors/IpcError'
import { zhishuErrorCodes } from '@shared/ipc/errors/zhishu'
import type { ZhishuUpdateInfo } from '@shared/ipc/schemas/zhishu'

const logger = loggerService.withContext('ZhishuLoginPage')

// Each copied code is tried once, so a used or expired one left on the clipboard does not retry on every focus. Kept
// outside the page: signing out opens a new page, with the code just used often still on the clipboard.
const triedCodes = new Set<string>()

/** i18n key for a sign-in failure; '' means show the site's own (already localized) text; null means stay quiet. */
function loginErrorKey(error: unknown): string | null {
  if (!(error instanceof IpcError)) return 'zhishu.error.unknown'
  switch (error.code) {
    case zhishuErrorCodes.INVALID_SITE:
      return 'zhishu.error.invalid_site'
    case zhishuErrorCodes.INVALID_LOGIN_CODE:
      return 'zhishu.error.invalid_login_code'
    case zhishuErrorCodes.LOGIN_CANCELLED:
      return null
    case zhishuErrorCodes.LOGIN_TIMEOUT:
      return 'zhishu.error.timeout'
    case zhishuErrorCodes.BROWSER_UNAVAILABLE:
      return 'zhishu.error.browser'
    case zhishuErrorCodes.NETWORK:
      return 'zhishu.error.network'
    case zhishuErrorCodes.TOO_MANY_ATTEMPTS:
      return 'zhishu.error.too_many'
    case zhishuErrorCodes.TWO_FACTOR_REQUIRED:
      return 'zhishu.error.two_factor'
    case zhishuErrorCodes.REJECTED:
      return ''
    default:
      return 'zhishu.error.unknown'
  }
}

type LoginMode = 'browser' | 'code' | 'password'

const LOGIN_MODES: { mode: LoginMode; icon: typeof LogIn; label: string }[] = [
  { mode: 'browser', icon: LogIn, label: 'zhishu.login.browser_mode' },
  { mode: 'code', icon: ClipboardPaste, label: 'zhishu.login.code_mode' },
  { mode: 'password', icon: KeyRound, label: 'zhishu.login.password_mode' }
]

/** Shown until the first sign-in on this computer: how to get a login code. */
const FIRST_LOGIN_STEPS = ['zhishu.login.step1', 'zhishu.login.step2', 'zhishu.login.step3']

/**
 * The only screen before sign-in. One app serves several sites, so before the first sign-in on this computer the
 * app does not know the user's site and offers only the login code: copied on the user's own site (its 工作台 page
 * or this app's download page), it signs in by itself when the app is opened or brought back, without the user
 * ever choosing a site, and nothing on this screen points at a site. Once the site is known (signed out, or the key
 * expired) the browser sign-in against it comes first, with the account-and-password form as the fallback.
 * Replaces the upstream first-run wizard.
 */
type ZhishuLoginPageProps = {
  /** The site stopped accepting the key while the app was open. */
  expired?: boolean
}

export default function ZhishuLoginPage({ expired = false }: ZhishuLoginPageProps) {
  const { t } = useTranslation()
  const { status, login, loginWithPassword, loginWithCode, cancelLogin } = useZhishuAccount()
  // The account's own site after a sign-in on this computer; before it there is no site to sign in to or link.
  const siteKnown = status?.siteKnown === true
  const site = status?.siteKnown ? status.site : ''
  const [mode, setMode] = useState<LoginMode>('browser')
  const shownMode: LoginMode = siteKnown ? mode : 'code'
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loginCode, setLoginCode] = useState('')
  const [phase, setPhase] = useState<'idle' | LoginMode>('idle')
  const [error, setError] = useState(() => (expired ? t('zhishu.login.expired') : ''))
  // A newer attempt (a code found while the browser sign-in waits) cancels the older one; only it updates the page.
  const attempt = useRef(0)
  // Updates otherwise need a sign-in; a build that cannot sign in must still learn there is a newer one.
  const [update, setUpdate] = useState<ZhishuUpdateInfo | null>(null)
  useEffect(() => {
    void ipcApi
      .request('zhishu.check_update')
      .then((info) => setUpdate(info.updateAvailable ? info : null))
      .catch((checkError: unknown) => logger.warn('Checking for a newer version failed', checkError as Error))
  }, [])

  const showError = (loginError: unknown) => {
    logger.warn('Zhishu sign-in failed', loginError as Error)
    const key = loginErrorKey(loginError)
    if (key === '') setError((loginError as Error).message)
    else if (key) setError(t(key))
  }

  const runLogin = async (kind: LoginMode, signIn: () => Promise<unknown>) => {
    const id = ++attempt.current
    setError('')
    setPhase(kind)
    try {
      await signIn()
    } catch (loginError) {
      if (id === attempt.current) showError(loginError)
    } finally {
      if (id === attempt.current) setPhase('idle')
    }
  }

  const handleBrowserLogin = async () => {
    const normalized = normalizeZhishuSite(site)
    if (!normalized) {
      setError(t('zhishu.error.invalid_site'))
      return
    }
    await runLogin('browser', () => login(normalized))
  }

  const handlePasswordLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const normalized = normalizeZhishuSite(site)
    if (!normalized) {
      setError(t('zhishu.error.invalid_site'))
      return
    }
    if (!username.trim() || !password) {
      setError(t('zhishu.error.missing_credentials'))
      return
    }
    await runLogin('password', () => loginWithPassword(normalized, username, password))
  }

  const handleCodeLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const code = loginCode.trim()
    if (!code) {
      setError(t('zhishu.error.missing_login_code'))
      return
    }
    triedCodes.add(code)
    await runLogin('code', () => loginWithCode(code))
  }

  // The website's 「复制登录码」 then opening (or switching back to) the app signs in by itself. A code found
  // while the browser sign-in waits replaces it (main cancels the wait); a sign-in already sending is left alone.
  const signInWithCopiedCode = useEffectEvent((code: string) => {
    if (!code || triedCodes.has(code) || phase === 'code' || phase === 'password') return
    triedCodes.add(code)
    // Kept in the box, so 「登录」 can repeat it after a failure.
    setLoginCode(code)
    void runLogin('code', () => loginWithCode(code))
  })
  useEffect(() => {
    const checkClipboard = () => {
      void ipcApi
        .request('zhishu.read_login_code')
        .then((code) => signInWithCopiedCode(code))
        .catch((readError: unknown) => logger.warn('Reading the copied login code failed', readError as Error))
    }
    checkClipboard()
    window.addEventListener('focus', checkClipboard)
    return () => window.removeEventListener('focus', checkClipboard)
  }, [])

  const switchMode = (next: LoginMode) => {
    setError('')
    setMode(next)
  }

  const busy = phase !== 'idle'
  const registerSite = normalizeZhishuSite(site)

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-sidebar text-foreground">
      <div
        className="drag flex h-[var(--app-top-chrome-height)] shrink-0 items-stretch justify-end"
        style={isWin ? { minHeight: 'env(titlebar-area-height, 0px)' } : undefined}>
        <WindowControls />
      </div>
      <div className="flex min-h-0 flex-1 px-2 pb-2">
        <section className="flex min-h-0 flex-1 items-center justify-center rounded-[12px] border-[0.5px] border-border bg-background px-6 pb-20">
          <div className="flex w-full max-w-[380px] flex-col items-center">
            <img src={AppLogo} alt="" className="size-16 rounded-xl" />
            <div className="mt-5 flex flex-col gap-2 text-center">
              <h1 className="m-0 font-semibold text-2xl text-foreground">{t('zhishu.app_name')}</h1>
              <p className="m-0 text-muted-foreground text-sm">{t('zhishu.login.subtitle')}</p>
            </div>
            {shownMode === 'browser' ? (
              <div className="mt-8 flex w-full flex-col gap-3">
                <Button
                  type="button"
                  size="lg"
                  className="h-11 w-full rounded-xl"
                  loading={phase === 'browser'}
                  disabled={phase === 'code'}
                  onClick={() => void handleBrowserLogin()}>
                  {phase !== 'browser' && <LogIn size={16} />}
                  {t('zhishu.login.button')}
                </Button>
                {phase === 'browser' && (
                  <div className="flex flex-col items-center gap-2 text-center">
                    <p className="m-0 text-muted-foreground text-sm">{t('zhishu.login.waiting')}</p>
                    <Button type="button" variant="ghost" size="sm" onClick={() => void cancelLogin()}>
                      {t('common.cancel')}
                    </Button>
                  </div>
                )}
                <p className="m-0 text-center text-muted-foreground text-xs">
                  {phase === 'code' ? t('zhishu.login.code_signing_in') : t('zhishu.login.code_hint')}
                </p>
              </div>
            ) : shownMode === 'code' ? (
              <form className="mt-8 flex w-full flex-col gap-3" onSubmit={(event) => void handleCodeLogin(event)}>
                {!siteKnown && (
                  <ol className="m-0 mb-2 flex list-none flex-col gap-2 p-0 text-foreground text-sm">
                    {FIRST_LOGIN_STEPS.map((step, index) => (
                      <li key={step} className="flex items-start gap-2.5">
                        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground text-xs">
                          {index + 1}
                        </span>
                        {t(step)}
                      </li>
                    ))}
                  </ol>
                )}
                <Input
                  aria-label={t('zhishu.login.code_placeholder')}
                  placeholder={t('zhishu.login.code_placeholder')}
                  autoComplete="off"
                  spellCheck={false}
                  value={loginCode}
                  disabled={busy}
                  onChange={(event) => setLoginCode(event.target.value)}
                />
                <Button type="submit" size="lg" className="h-11 w-full rounded-xl" loading={phase === 'code'}>
                  {t('zhishu.login.submit')}
                </Button>
                {siteKnown && (
                  <p className="m-0 text-center text-muted-foreground text-xs">{t('zhishu.login.code_hint')}</p>
                )}
                <p className="m-0 text-center text-muted-foreground text-xs">{t('zhishu.login.code_paste_hint')}</p>
              </form>
            ) : (
              <form className="mt-8 flex w-full flex-col gap-3" onSubmit={(event) => void handlePasswordLogin(event)}>
                <Input
                  aria-label={t('zhishu.login.username')}
                  placeholder={t('zhishu.login.username')}
                  autoComplete="username"
                  value={username}
                  disabled={busy}
                  onChange={(event) => setUsername(event.target.value)}
                />
                <Input
                  type="password"
                  aria-label={t('zhishu.login.password')}
                  placeholder={t('zhishu.login.password')}
                  autoComplete="current-password"
                  value={password}
                  disabled={busy}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <Button type="submit" size="lg" className="h-11 w-full rounded-xl" loading={phase === 'password'}>
                  {t('zhishu.login.submit')}
                </Button>
              </form>
            )}
            {error && (
              <p role="alert" className="m-0 mt-3 text-center text-destructive text-sm">
                {error}
              </p>
            )}
            {update && (
              <div className="mt-4 flex w-full flex-col items-center gap-1 rounded-xl border border-border px-4 py-3 text-center">
                <p className="m-0 text-foreground text-sm">
                  {t('zhishu.login.update_available', { version: update.latest })}
                </p>
                {update.pageUrl ? (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    onClick={() => void openExternalWebsite(update.pageUrl)}>
                    {t('zhishu.login.update_download')}
                  </Button>
                ) : (
                  <p className="m-0 text-muted-foreground text-xs">{t('zhishu.login.update_on_site')}</p>
                )}
              </div>
            )}
            {registerSite && (
              <div className="mt-8 flex w-full flex-col items-center gap-2">
                {LOGIN_MODES.filter((item) => item.mode !== shownMode).map((item) => (
                  <Button
                    key={item.mode}
                    type="button"
                    variant="link"
                    size="sm"
                    disabled={busy}
                    onClick={() => switchMode(item.mode)}>
                    <item.icon size={14} />
                    {t(item.label)}
                  </Button>
                ))}
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="text-muted-foreground"
                  onClick={() => void openExternalWebsite(`${registerSite}/sign-up`)}>
                  {t('zhishu.login.no_account')}
                </Button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
