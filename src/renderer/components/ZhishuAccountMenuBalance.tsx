import { ChevronRight, Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { DropdownMenuItem } from '@cherrystudio/ui'
import { useZhishuBalance } from '@renderer/hooks/useZhishuBalance'
import { openZhishuRecharge } from '@renderer/services/zhishuAppPage'
import { cn } from '@renderer/utils/style'

import { ZhishuCheckinMenuRow } from './ZhishuCheckin'

type ZhishuAccountMenuBalanceProps = {
  onRequestClose?: () => void
}

/** Zhishu build: the first rows of the account menu — the balance and the daily check-in. */
export default function ZhishuAccountMenuBalance(props: ZhishuAccountMenuBalanceProps) {
  return (
    <>
      <BalanceRow {...props} />
      <ZhishuCheckinMenuRow />
    </>
  )
}

/** Balance and image vouchers on every page, and the top-up (team members see the shared balance without it). */
function BalanceRow({ onRequestClose }: ZhishuAccountMenuBalanceProps) {
  const { t } = useTranslation()
  const { loggedIn, balance } = useZhishuBalance()
  const data = balance.data
  if (!loggedIn || !data?.display) return null

  const imageCredits = data.imageCreditsEnabled ? data.imageCredits : null
  const summary = (
    <>
      <Wallet className="!text-muted-foreground size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-left">
        <span className={cn('tabular-nums', data.low && 'text-warning')}>{data.display}</span>
        {imageCredits !== null && (
          <span className="text-muted-foreground">
            {' · '}
            {t('zhishu.account.image_credits', { number: imageCredits })}
          </span>
        )}
      </span>
    </>
  )

  if (data.teamMember)
    return (
      <div className="flex h-8 min-h-8 items-center gap-2 px-2 text-[13px] text-foreground leading-5">{summary}</div>
    )

  return (
    <DropdownMenuItem
      className="h-8 min-h-8 gap-2 py-0"
      onSelect={() => {
        onRequestClose?.()
        void openZhishuRecharge()
      }}>
      {summary}
      <span className="ml-auto flex shrink-0 items-center gap-1 text-muted-foreground">
        {t('zhishu.account.recharge')}
        <ChevronRight className="size-4" aria-hidden />
      </span>
    </DropdownMenuItem>
  )
}
