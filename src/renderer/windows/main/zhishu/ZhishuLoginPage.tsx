import { KeyRound, LogIn } from 'lucide-react'
import type { FormEvent } from 'react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Input } from '@cherrystudio/ui'
import { loggerService } from '@logger'
import AppLogo from '@renderer/assets/images/logo.png'
import { WindowControls } from '@renderer/components/WindowControls'
import { ipcApi } from '@renderer/ipc'
import { useZhishuAccount } from '@renderer/pages/settings/ZhishuSettings'
import { openExternalWebsite } from '@renderer/services/website'
import { isWin } from '@renderer/utils/platform'
import { normalizeZhishuSite, ZHISHU_DEFAULT_SITE } from '@shared/data/presets/zhishu'
import { IpcError } from '@shared/ipc/errors/IpcError'
import { zhishuErrorCodes } from '@shared/ipc/errors/zhishu'
import type { ZhishuUpdateInfo } from '@shared/ipc/schemas/zhishu'

const logger = loggerService.withContext('ZhishuLoginPage')

/** i18n key for a sign-in failure; '' means show the site's own (already localized) text; null means stay quiet. */
function loginErrorKey(error: unknown): string | null {
  if (!(error instanceof IpcError)) return 'zhishu.error.unknown'
  switch (error.code) {
    case zhishuErrorCodes.INVALID_SITE:
      return 'zhishu.error.invalid_site'
    case zhishuErrorCodes.LOGIN_CANCELLED:
      return null
    case zhishuErrorCodes.LOGIN_TIMEOUT:
      return 'zhishu.error.timeout'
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

/**
 * The only screen before sign-in. The main way is the browser (every login method of the website
 * works there); the account-and-password form is the fallback for users who stay in the app.
 * Replaces the upstream first-run wizard.
 */
type ZhishuLoginPageProps = {
  /** The site stopped accepting the key while the app was open. */
  expired?: boolean
}

export default function ZhishuLoginPage({ expired = false }: ZhishuLoginPageProps) {
  const { t } = useTranslation()
  const { status, login, loginWithPassword, cancelLogin } = useZhishuAccount()
  // The account's own site after a sign-in on this computer, otherwise the main site.
  const site = status?.site ?? ZHISHU_DEFAULT_SITE
  const [mode, setMode] = useState<'browser' | 'password'>('browser')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [phase, setPhase] = useState<'idle' | 'browser' | 'password'>('idle')
  const [error, setError] = useState(() => (expired ? t('zhishu.login.expired') : ''))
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

  const handleBrowserLogin = async () => {
    const normalized = normalizeZhishuSite(site)
    if (!normalized) {
      setError(t('zhishu.error.invalid_site'))
      return
    }
    setError('')
    setPhase('browser')
    try {
      await login(normalized)
    } catch (loginError) {
      showError(loginError)
    } finally {
      setPhase('idle')
    }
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
    setError('')
    setPhase('password')
    try {
      await loginWithPassword(normalized, username, password)
    } catch (loginError) {
      showError(loginError)
    } finally {
      setPhase('idle')
    }
  }

  const switchMode = (next: 'browser' | 'password') => {
    setError('')
    setMode(next)
  }

  const busy = phase !== 'idle'
  const registerSite = normalizeZhishuSite(site) ?? ZHISHU_DEFAULT_SITE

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
            {mode === 'browser' ? (
              <div className="mt-8 flex w-full flex-col gap-3">
                <Button
                  type="button"
                  size="lg"
                  className="h-11 w-full rounded-xl"
                  loading={phase === 'browser'}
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
              </div>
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
                <Button type="button" variant="link" size="sm" onClick={() => void openExternalWebsite(update.pageUrl)}>
                  {t('zhishu.login.update_download')}
                </Button>
              </div>
            )}
            <div className="mt-8 flex w-full flex-col items-center gap-2">
              {mode === 'browser' ? (
                <Button type="button" variant="link" size="sm" disabled={busy} onClick={() => switchMode('password')}>
                  <KeyRound size={14} />
                  {t('zhishu.login.password_mode')}
                </Button>
              ) : (
                <Button type="button" variant="link" size="sm" disabled={busy} onClick={() => switchMode('browser')}>
                  <LogIn size={14} />
                  {t('zhishu.login.browser_mode')}
                </Button>
              )}
              <Button
                type="button"
                variant="link"
                size="sm"
                className="text-muted-foreground"
                onClick={() => void openExternalWebsite(`${registerSite}/sign-up`)}>
                {t('zhishu.login.no_account')}
              </Button>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
