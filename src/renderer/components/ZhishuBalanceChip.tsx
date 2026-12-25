import { Ticket } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Popover, PopoverContent, PopoverTrigger } from '@cherrystudio/ui'
import { useZhishuBalance } from '@renderer/hooks/useZhishuBalance'
import { useZhishuSetupGift } from '@renderer/hooks/useZhishuSetupGift'
import { cn } from '@renderer/utils/style'

import { ZhishuBalancePanel } from './ZhishuBalanceCard'

/**
 * Zhishu build: the balance (and image vouchers) at the right of the chat and agent top bars, quiet until it runs low.
 * A new user gift still to claim is named in front of it, since nothing else on these pages does; a used-up spending
 * limit takes its place. Opens the same balance card the agent session pane shows, with the gift, check-in and top-up.
 */
export default function ZhishuBalanceChip() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { status, loggedIn, balance } = useZhishuBalance()
  const { gift } = useZhishuSetupGift(loggedIn)
  const data = balance.data
  const limitText = status?.spendLimitReached ? t('zhishu.account.chip_limit') : ''
  if (!loggedIn || (!data?.display && !limitText)) return null

  const imageCredits = !limitText && data?.imageCreditsEnabled ? data.imageCredits : null
  const giftReady = !limitText && gift?.status === 'available'
  const giftText = giftReady ? t('zhishu.gift.chip', { amount: gift.amountDisplay }) : ''
  const shown = limitText || (data?.display ?? '')
  const balanceLabel =
    imageCredits !== null
      ? t('zhishu.account.chip_label_credits', { balance: shown, number: imageCredits })
      : t('zhishu.account.chip_label', { balance: shown })
  const label = limitText || [giftText, balanceLabel].filter(Boolean).join(' · ')

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cn(
            'ml-2 inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs tabular-nums transition-colors [-webkit-app-region:no-drag]',
            limitText || data?.low
              ? 'border-warning-border bg-warning-subtle text-warning-subtle-foreground'
              : 'border-border-subtle text-muted-foreground hover:bg-accent hover:text-foreground'
          )}>
          {giftText && (
            <>
              <span className="font-medium text-primary">{giftText}</span>
              <span aria-hidden>·</span>
            </>
          )}
          <span>{shown}</span>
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
