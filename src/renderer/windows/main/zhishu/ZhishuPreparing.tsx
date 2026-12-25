import { LoaderCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import AppLogo from '@renderer/assets/images/logo.png'
import { WindowControls } from '@renderer/components/WindowControls'
import { isWin } from '@renderer/utils/platform'

// Usually done in a couple of seconds; past this the text says it is the network, so it does not look like a hang.
const SLOW_AFTER_MS = 8000

/** Between signing in and the app: the account's models are being fetched. Laid out like the login page before it. */
export default function ZhishuPreparing() {
  const { t } = useTranslation()
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-sidebar text-foreground">
      <div
        className="drag flex h-[var(--app-top-chrome-height)] shrink-0 items-stretch justify-end"
        style={isWin ? { minHeight: 'env(titlebar-area-height, 0px)' } : undefined}>
        <WindowControls />
      </div>
      <div className="flex min-h-0 flex-1 px-2 pb-2">
        <section className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 rounded-[12px] border-[0.5px] border-border bg-background px-6 pb-20">
          <img src={AppLogo} alt="" className="size-16 rounded-xl" />
          <p role="status" className="m-0 flex items-center gap-2 text-muted-foreground text-sm">
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
            {t(slow ? 'zhishu.login.preparing_slow' : 'zhishu.login.preparing')}
          </p>
        </section>
      </div>
    </div>
  )
}
