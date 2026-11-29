import type { ReactElement } from 'react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'

import { loggerService } from '@logger'
import { AppShell } from '@renderer/components/layout/AppShell'
import { ipcApi, useIpcOn } from '@renderer/ipc'
import { useZhishuAccount } from '@renderer/pages/settings/ZhishuSettings'

const logger = loggerService.withContext('ZhishuGate')
const ZhishuLoginPage = lazy(() => import('./ZhishuLoginPage'))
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
  const { status, error, verify, prepare, applyStatus, hasPendingSignIn } = useZhishuAccount()
  const loggedIn = status?.loggedIn === true
  const preparedRef = useRef(false)
  const [preparing, setPreparing] = useState(false)
  const [expired, setExpired] = useState(false)

  // Uncaught errors in this window go to the site's error reports; an error repeating in a loop is sent once.
  useEffect(() => {
    const sent = new Set<string>()
    const send = (reason: unknown) => {
      const error = reason instanceof Error ? reason : null
      const message = (error?.message || String(reason)).slice(0, 2000)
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
  }, [])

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
    void (async () => {
      try {
        const next = afterSignIn ? null : await verify()
        if (afterSignIn || next?.loggedIn) await prepare()
      } catch (prepareError) {
        logger.warn('Preparing the Zhishu account failed', prepareError as Error)
      } finally {
        setPreparing(false)
      }
    })()
  }, [hasPendingSignIn, loggedIn, prepare, verify])

  if (!status && !error) return props.fallback
  if (!loggedIn) {
    return (
      <Suspense fallback={props.fallback}>
        <ZhishuLoginPage expired={expired} />
      </Suspense>
    )
  }
  if (preparing || hasPendingSignIn()) return props.fallback
  return (
    <>
      <AppShell />
      <Suspense fallback={null}>
        <ZhishuWelcome />
      </Suspense>
    </>
  )
}
