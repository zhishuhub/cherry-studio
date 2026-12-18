import { Ticket } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Popover, PopoverContent, PopoverTrigger } from '@cherrystudio/ui'
import { useZhishuBalance } from '@renderer/hooks/useZhishuBalance'
import { cn } from '@renderer/utils/style'

import { ZhishuBalancePanel } from './ZhishuBalanceCard'

/**
 * Zhishu build: the balance (and image vouchers) at the right of the chat top bar, quiet until it runs low.
 * Opens the same balance card the agent session pane shows, with the in-app top-up.
 */
export default function ZhishuBalanceChip() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { loggedIn, balance } = useZhishuBalance()
  const data = balance.data
  if (!loggedIn || !data?.display) return null

  const imageCredits = data.imageCreditsEnabled ? data.imageCredits : null
  const label =
    imageCredits !== null
      ? t('zhishu.account.chip_label_credits', { balance: data.display, number: imageCredits })
      : t('zhishu.account.chip_label', { balance: data.display })

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cn(
            'ml-2 inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs tabular-nums transition-colors [-webkit-app-region:no-drag]',
            data.low
              ? 'border-warning-border bg-warning-subtle text-warning-subtle-foreground'
              : 'border-border-subtle text-muted-foreground hover:bg-accent hover:text-foreground'
          )}>
          <span>{data.display}</span>
          {imageCredits !== null && (
            <>
              <span aria-hidden>·</span>
              <Ticket className="size-3.5" strokeWidth={1.5} aria-hidden />
              <span>{imageCredits}</span>
            </>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={6} className="w-64 p-3">
        <ZhishuBalancePanel onAction={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  )
}
