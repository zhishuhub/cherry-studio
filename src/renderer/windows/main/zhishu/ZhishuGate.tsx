import type { ReactElement } from 'react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useInvalidateCache } from '@data/hooks/useDataApi'
import { loggerService } from '@logger'
import { McpInteractionHost } from '@renderer/components/McpInteractionHost'
import { ipcApi, useIpcOn } from '@renderer/ipc'
import { setUpZhishuLocalAgents, useZhishuAccount } from '@renderer/pages/settings/ZhishuSettings'
import { EVENT_NAMES, EventEmitter } from '@renderer/services/EventService'
import { toast } from '@renderer/services/toast'
import { isCancellation } from '@shared/utils/errorReporting'

import { AppShell } from '../AppShell'
import ZhishuPreparing from './ZhishuPreparing'
import { showSidebarLabelsOnce } from './zhishuSidebarLabels'

const logger = loggerService.withContext('ZhishuGate')
const ZhishuBackupReminder = lazy(() => import('./ZhishuBackupReminder'))
const ZhishuBalanceWatcher = lazy(() => import('@renderer/components/ZhishuBalanceWatcher'))
const ZhishuLoginPage = lazy(() => import('./ZhishuLoginPage'))
const ZhishuUpdateCard = lazy(() => import('./ZhishuUpdateCard'))
const ZhishuWelcome = lazy(() => import('./ZhishuWelcome'))
// Same cap main applies per run.
const MAX_REPORTED_ERRORS = 10

type ZhishuGateProps = {
  fallback: ReactElement
}

/**
 * Zhishu Workbench: the app opens on the login page until the user signs in with their site account.
 * Right after a sign-in the window waits for the account's models; on a normal start the app shows at
 * once while a revoked key is dropped and the site's model list and defaults are picked up.
 */
export default function ZhishuGate(props: ZhishuGateProps) {
  const { status, error, verify, prepare, refreshModels, applyStatus, hasPendingSignIn, showSyncFailure } =
    useZhishuAccount()
  const { t } = useTranslation()
  const invalidate = useInvalidateCache()
  const loggedIn = status?.loggedIn === true
  const preparedRef = useRef(false)
  const [preparing, setPreparing] = useState(false)
  const [expired, setExpired] = useState(false)

  // Uncaught errors in this window go to the site's error reports; an error repeating in a loop is sent once. Signing
  // in starts over: main drops what comes before it, and the same error may be reported then.
  useEffect(() => {
    const sent = new Set<string>()
    const send = (reason: unknown) => {
      // Stopping an answer or leaving a page aborts requests; nothing failed.
      if (isCancellation(reason)) return
      const error = reason instanceof Error ? reason : null
      const message = (error?.message || String(reason)).slice(0, 2000)
      // Browsers raise this for layout loops that settle on their own; it is not a fault.
      if (message.startsWith('ResizeObserver loop')) return
      // A resize request that arrives while the window is closing; nothing is lost.
      if (message === 'Main window does not exist or has been destroyed') return
      if (sent.has(message) || sent.size >= MAX_REPORTED_ERRORS) return
      sent.add(message)
      void ipcApi
        .request('zhishu.report_error', { message, detail: (error?.stack ?? '').slice(0, 20_000) })
        .catch(() => {})
    }
    const onError = (event: ErrorEvent) => send(event.error ?? event.message)
    const onRejection = (event: PromiseRejectionEvent) => send(event.reason)
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }, [loggedIn])

  // The site stopped accepting the key mid-session: straight back to the login page, with a notice.
  useIpcOn('zhishu.signed_out', (next) => {
    setExpired(true)
    void applyStatus(next)
  })

  useEffect(() => {
    if (!loggedIn) {
      preparedRef.current = false
      return
    }
    if (preparedRef.current) return
    preparedRef.current = true
    setExpired(false)
    const afterSignIn = hasPendingSignIn()
    if (afterSignIn) setPreparing(true)
    const run = async (checkKey: boolean) => {
      try {
        const next = checkKey ? await verify() : null
        if (next && !next.loggedIn) return
        await prepare()
        // Installs can take minutes; they run behind the open window.
        void setUpZhishuLocalAgents(() => invalidate('/agents')).catch((setUpError: unknown) =>
          logger.warn('Setting up the Zhishu agents failed', setUpError as Error)
        )
      } catch (prepareError) {
        logger.warn('Preparing the Zhishu account failed', prepareError as Error)
        // Without the site's models nothing can be chatted with, so this must not fail quietly.
        void showSyncFailure(prepareError, () => void run(true))
      } finally {
        setPreparing(false)
      }
    }
    void run(!afterSignIn)
  }, [hasPendingSignIn, invalidate, loggedIn, prepare, showSyncFailure, verify])

  useEffect(() => {
    if (loggedIn) showSidebarLabelsOnce()
  }, [loggedIn])

  useEffect(() => {
    const refresh = async () => {
      try {
        await refreshModels()
        toast.success(t('zhishu.account.models_refreshed'))
      } catch (refreshError) {
        logger.warn('Refreshing Zhishu models failed', refreshError as Error)
        void showSyncFailure(refreshError, () => void refresh())
      }
    }
    return EventEmitter.on(EVENT_NAMES.ZHISHU_REFRESH_MODELS, refresh)
  }, [refreshModels, showSyncFailure, t])

  if (!status && !error) return props.fallback
  if (!loggedIn) {
    return (
      <Suspense fallback={props.fallback}>
        <ZhishuLoginPage expired={expired} />
      </Suspense>
    )
  }
  if (preparing || hasPendingSignIn()) return <ZhishuPreparing />
  return (
    <>
      <McpInteractionHost>
        <AppShell />
      </McpInteractionHost>
      <Suspense fallback={null}>
        <ZhishuBalanceWatcher />
        <ZhishuWelcome />
        <ZhishuUpdateCard />
        <ZhishuBackupReminder />
      </Suspense>
    </>
  )
}
