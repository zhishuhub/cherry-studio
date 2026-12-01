import { RefreshCw } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'

import { Button, Tooltip } from '@cherrystudio/ui'
import { useZhishuSetupGift } from '@renderer/hooks/useZhishuSetupGift'
import { ipcApi } from '@renderer/ipc'
import { openExternalWebsite } from '@renderer/services/website'
import { cn } from '@renderer/utils/style'

/**
 * Zhishu build: agent sessions run on the site's keys, so the session pane shows the account's balance and spend
 * on the site instead of the CLI's own plan limits.
 */
export function ZhishuBalanceCard() {
  const { t } = useTranslation()
  const titleId = useId()
  // Same key and request as useZhishuAccount, so the cached status is shared.
  const { data: status } = useSWR('zhishu/status', () => ipcApi.request('zhishu.get_status', { verify: false }), {
    revalidateOnFocus: false,
    revalidateOnReconnect: false
  })
  const loggedIn = status?.loggedIn === true
  const balance = useSWR(loggedIn ? 'zhishu/balance' : null, () => ipcApi.request('zhishu.get_balance'))
  const spend = useSWR(loggedIn ? 'zhishu/spend' : null, () => ipcApi.request('zhishu.get_spend'))
  const { gift, claiming, claim } = useZhishuSetupGift(loggedIn)
  if (!loggedIn) return null

  const site = status?.site ?? ''
  const balanceText =
    !balance.data && !balance.error ? '…' : balance.data?.display || t('zhishu.account.balance_unavailable')
  const refreshLabel = t('common.refresh')

  return (
    <section aria-labelledby={titleId} className="border-t border-border-subtle px-3 py-3">
      <div className="mb-2 flex min-h-6 items-center justify-between gap-2">
        <h3 id={titleId} className="text-xs font-medium text-muted-foreground">
          {t('zhishu.account.title')}
        </h3>
        <Tooltip content={refreshLabel}>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={refreshLabel}
            className="text-muted-foreground"
            disabled={balance.isValidating}
            onClick={() => {
              void balance.mutate()
              void spend.mutate()
            }}>
            <RefreshCw className="size-3.5" strokeWidth={1.5} />
          </Button>
        </Tooltip>
      </div>
      <div className="space-y-1.5 text-xs">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-muted-foreground">{t('zhishu.account.balance')}</span>
          <span className={cn('font-medium tabular-nums', balance.data?.low && 'text-destructive')}>{balanceText}</span>
        </div>
        {(spend.data?.today || spend.data?.month) && (
          <p className="text-end text-muted-foreground tabular-nums">
            {t('zhishu.account.spend', { today: spend.data.today, month: spend.data.month })}
          </p>
        )}
      </div>
      {gift?.status === 'available' && (
        <Button size="sm" className="mt-2.5 w-full" loading={claiming} onClick={() => void claim()}>
          {t('zhishu.gift.claim_short', { amount: gift.amountDisplay })}
        </Button>
      )}
      <div className="mt-2.5 flex gap-2">
        <Button
          size="sm"
          variant="outline"
          className="flex-1"
          onClick={() => void openExternalWebsite(`${site}/wallet`)}>
          {t('zhishu.account.recharge')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="flex-1"
          onClick={() => void openExternalWebsite(`${site}/usage-logs`)}>
          {t('zhishu.account.usage')}
        </Button>
      </div>
    </section>
  )
}
