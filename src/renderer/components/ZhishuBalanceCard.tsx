import { RefreshCw, Ticket } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Tooltip } from '@cherrystudio/ui'
import { useZhishuBalance } from '@renderer/hooks/useZhishuBalance'
import { useZhishuCheckin } from '@renderer/hooks/useZhishuCheckin'
import { useZhishuSetupGift } from '@renderer/hooks/useZhishuSetupGift'
import { openZhishuRecharge, openZhishuUsageLogs } from '@renderer/services/zhishuAppPage'
import { cn } from '@renderer/utils/style'

import { ZhishuCheckinPanel } from './ZhishuCheckin'
import { ZhishuSpendLimitNotice } from './ZhishuSpendLimitNotice'

type ZhishuBalancePanelProps = {
  /** Called before the panel opens the top-up dialog or a website page (a popover closes itself). */
  onAction?: () => void
  className?: string
}

/**
 * Zhishu build: the account's balance, image vouchers, spend, the daily check-in and the top-up entry. The same content shows in the
 * agent session pane and in the chat top bar's balance popover.
 */
export function ZhishuBalancePanel({ onAction, className }: ZhishuBalancePanelProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const { status, loggedIn, balance, spend, refresh } = useZhishuBalance({ spend: true })
  const { gift, claiming, claim } = useZhishuSetupGift(loggedIn)
  const { checkin } = useZhishuCheckin()
  if (!loggedIn) return null

  const data = balance.data
  const teamMember = data?.teamMember === true
  const balanceText = !data && !balance.error ? '…' : data?.display || t('zhishu.account.balance_unavailable')
  // Vouchers show only on a site that has them on and reports them (0 included).
  const imageCredits = data?.imageCreditsEnabled ? data.imageCredits : null
  const refreshLabel = t('common.refresh')
  const giftReady = gift?.status === 'available'

  return (
    <section aria-labelledby={titleId} className={cn('text-xs', className)}>
      <div className="mb-1.5 flex min-h-6 items-center justify-between gap-2">
        <h3 id={titleId} className="font-medium text-muted-foreground text-xs">
          {t('zhishu.account.title')}
        </h3>
        <Tooltip content={refreshLabel}>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={refreshLabel}
            className="text-muted-foreground"
            disabled={balance.isValidating}
            onClick={refresh}>
            <RefreshCw className={cn('size-3.5', balance.isValidating && 'animate-spin')} strokeWidth={1.5} />
          </Button>
        </Tooltip>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-semibold text-foreground text-xl tabular-nums leading-7">{balanceText}</span>
        {imageCredits !== null && (
          <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 text-primary">
            <Ticket className="size-3.5" strokeWidth={1.5} aria-hidden />
            {t('zhishu.account.image_credits', { number: imageCredits })}
          </span>
        )}
      </div>
      {status?.spendLimitReached && <ZhishuSpendLimitNotice className="mt-2" onAction={onAction} />}
      {data?.low && (teamMember || !giftReady) && (
        <p
          role="status"
          className="mt-2 rounded-md border border-warning-border bg-warning-subtle px-2 py-1.5 text-warning-subtle-foreground">
          {t(teamMember ? 'zhishu.account.low_hint_team' : 'zhishu.account.low_hint')}
        </p>
      )}
      {teamMember && !data?.low && <p className="mt-2 text-muted-foreground">{t('zhishu.account.team_shared')}</p>}
      {(spend.data?.today || spend.data?.month) && (
        <dl className="mt-2 grid grid-cols-2 gap-2">
          <div>
            <dt className="text-muted-foreground">
              {t(teamMember ? 'zhishu.account.my_today' : 'zhishu.account.today')}
            </dt>
            <dd className="font-medium text-foreground tabular-nums">{spend.data.today || '—'}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">
              {t(teamMember ? 'zhishu.account.my_month' : 'zhishu.account.month')}
            </dt>
            <dd className="font-medium text-foreground tabular-nums">{spend.data.month || '—'}</dd>
          </div>
        </dl>
      )}
      {giftReady && (
        <Button size="sm" className="mt-2.5 w-full" loading={claiming} onClick={() => void claim()}>
          {t('zhishu.gift.claim_short', { amount: gift.amountDisplay })}
        </Button>
      )}
      <ZhishuCheckinPanel />
      <div className="mt-2.5 flex gap-2">
        {!teamMember && (
          <Button
            size="sm"
            // With a check-in above, that is the card's main button.
            variant={checkin ? 'outline' : 'default'}
            className="flex-1"
            onClick={() => {
              onAction?.()
              void openZhishuRecharge()
            }}>
            {t('zhishu.account.recharge')}
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          className="flex-1"
          onClick={() => {
            onAction?.()
            void openZhishuUsageLogs()
          }}>
          {t('zhishu.account.details')}
        </Button>
      </div>
    </section>
  )
}

/**
 * Zhishu build: agent sessions run on the site's keys, so the session pane shows the account's balance and spend
 * on the site instead of the CLI's own plan limits.
 */
export function ZhishuBalanceCard() {
  return <ZhishuBalancePanel className="border-t border-border-subtle px-3 py-3" />
}
