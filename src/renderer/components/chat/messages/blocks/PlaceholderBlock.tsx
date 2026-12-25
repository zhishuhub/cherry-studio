import React from 'react'
import { useTranslation } from 'react-i18next'

import { StreamWait } from '@renderer/components/StreamText'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

interface PlaceholderBlockProps {
  isProcessing: boolean
  createdAt: string
  status?: PlaceholderStatus
}

export type PlaceholderStatus = 'generating' | 'preparing' | 'thinking' | 'usingTools'

const PLACEHOLDER_LABEL_KEYS: Record<PlaceholderStatus, string> = {
  generating: 'message.tools.placeholder.generating',
  preparing: 'message.tools.placeholder.preparing',
  thinking: 'message.tools.placeholder.thinking',
  usingTools: 'message.tools.placeholder.usingTools'
}

type Translate = (key: string, options?: Record<string, number | string>) => string

function getElapsedMs(createdAt: string): number {
  const createdAtMs = Date.parse(createdAt)
  if (!Number.isFinite(createdAtMs)) return 0
  return Math.max(0, Date.now() - createdAtMs)
}

export function usePlaceholderElapsedMs(createdAt: string): number {
  const [elapsedSeconds, setElapsedSeconds] = React.useState(() => Math.floor(getElapsedMs(createdAt) / 1000))

  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      const elapsedMs = getElapsedMs(createdAt)
      setElapsedSeconds(Math.floor(elapsedMs / 1000))
      timer = setTimeout(tick, 1000 - (elapsedMs % 1000))
    }
    tick()

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return
      clearTimeout(timer)
      tick()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [createdAt])

  return elapsedSeconds * 1000
}

export function formatPlaceholderElapsed(elapsedMs: number, t: Translate): string {
  const safeElapsedMs = Math.max(0, Math.floor(elapsedMs))
  const totalSeconds = Math.round(safeElapsedMs / 1000)
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = String(totalSeconds % 60)

  if (days > 0) return t('message.tools.placeholder.elapsed.days', { days, hours, minutes, seconds })
  if (hours > 0) return t('message.tools.placeholder.elapsed.hours', { hours, minutes, seconds })
  if (minutes > 0) return t('message.tools.placeholder.elapsed.minutes', { minutes, seconds })
  return t('message.tools.placeholder.elapsed.seconds', { seconds })
}

// Some models on the Zhishu site take 15–70 s before the first word; past this point the placeholder says the
// model is still working and counts the wait, so a slow start does not look like a hang.
const ZHISHU_SLOW_START_MS = 10_000
// Past a minute it also says what the user can do; reasoning can take this long too, so it does not call it slow.
const ZHISHU_VERY_SLOW_START_MS = 60_000

function ZhishuStreamWait({ status, label }: { status: PlaceholderStatus; label?: string }) {
  const { t } = useTranslation()
  // Counted from when this wait began, not the message's createdAt: a failed reply retried in place keeps its row
  // and its original timestamp, and the count would start minutes in.
  const [startedAt] = React.useState(() => new Date().toISOString())
  const waitedMs = usePlaceholderElapsedMs(startedAt)
  // Only while nothing has arrived yet; once the reply starts the usual labels take over.
  if (status !== 'preparing' || waitedMs < ZHISHU_SLOW_START_MS) return <StreamWait label={label} />

  const verySlow = waitedMs >= ZHISHU_VERY_SLOW_START_MS
  const elapsed = formatPlaceholderElapsed(waitedMs, t)
  return (
    <StreamWait
      label={
        // Screen readers read this status out whenever its text changes: they get each stage once, without the count.
        <>
          <span aria-hidden="true">
            {t(verySlow ? 'zhishu.message.very_slow' : 'zhishu.message.slow_start', { elapsed })}
          </span>
          <span className="sr-only">
            {t(verySlow ? 'zhishu.message.very_slow_spoken' : 'zhishu.message.slow_start_spoken')}
          </span>
        </>
      }
    />
  )
}

const PlaceholderBlock: React.FC<PlaceholderBlockProps> = ({ isProcessing, status = 'preparing' }) => {
  const { t } = useTranslation()

  if (isProcessing) {
    const label = status === 'usingTools' ? t(PLACEHOLDER_LABEL_KEYS[status]) : undefined
    return isZhishuManaged() ? <ZhishuStreamWait status={status} label={label} /> : <StreamWait label={label} />
  }
  return null
}
export default React.memo(PlaceholderBlock)
