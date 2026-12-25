import { LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  formatPlaceholderElapsed,
  usePlaceholderElapsedMs
} from '@renderer/components/chat/messages/blocks/PlaceholderBlock'

/** When each running painting was first seen running, so looking at another one in between does not restart it. */
const startedAtById = new Map<string, string>()

/** Called once a painting is not running, so its next run counts from zero. */
export function forgetZhishuPaintingWait(paintingId: string): void {
  startedAtById.delete(paintingId)
}

/**
 * Zhishu build: a picture can take a minute or two, and the canvas alone looks the same whether it is being drawn or
 * stuck. Says how long it has been and that leaving is fine. Mount with the painting id as `key`.
 */
export default function ZhishuPaintingWait({ paintingId }: { paintingId: string }) {
  const { t } = useTranslation()
  const [startedAt] = useState(() => {
    const known = startedAtById.get(paintingId) ?? new Date().toISOString()
    startedAtById.set(paintingId, known)
    return known
  })
  const elapsed = formatPlaceholderElapsed(usePlaceholderElapsedMs(startedAt), t)

  return (
    <p role="timer" className="flex min-w-0 items-center gap-1.5 text-muted-foreground text-xs tabular-nums">
      <LoaderCircle className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
      <span className="truncate">{t('zhishu.paintings.waiting', { elapsed })}</span>
    </p>
  )
}
