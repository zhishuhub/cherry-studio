import { ChevronRight, Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'
import { useZhishuBalance } from '@renderer/hooks/useZhishuBalance'
import { openZhishuRecharge } from '@renderer/services/zhishuAppPage'
import { cn } from '@renderer/utils/style'

type ZhishuAccountMenuBalanceProps = {
  onRequestClose?: () => void
}

/**
 * Zhishu build: the first row of the account menu — balance and image vouchers on every page, and the top-up
 * (team members see the shared balance without it).
 */
export default function ZhishuAccountMenuBalance({ onRequestClose }: ZhishuAccountMenuBalanceProps) {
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
  const rowClass =
    'flex h-8 min-h-8 w-full items-center justify-start gap-2 rounded-md bg-transparent px-2 py-0 text-[13px] text-foreground leading-5'

  if (data.teamMember) return <div className={rowClass}>{summary}</div>

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={rowClass}
      onClick={() => {
        onRequestClose?.()
        void openZhishuRecharge()
      }}>
      {summary}
      <span className="ml-auto flex shrink-0 items-center gap-1 text-muted-foreground">
        {t('zhishu.account.recharge')}
        <ChevronRight className="size-4" aria-hidden />
      </span>
    </Button>
  )
}
