import { useNavigate } from '@tanstack/react-router'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'

import { Button, Divider } from '@cherrystudio/ui'
import { loggerService } from '@logger'
import {
  SettingGroup,
  SettingRow,
  SettingRowTitle,
  SettingsContentColumn
} from '@renderer/components/SettingsPrimitives'
import { UserProfileEditor } from '@renderer/components/UserProfileEditor'
import { ZhishuSpendLimitNotice } from '@renderer/components/ZhishuSpendLimitNotice'
import { useTheme } from '@renderer/hooks/useTheme'
import { useZhishuSetupGift } from '@renderer/hooks/useZhishuSetupGift'
import { ipcApi } from '@renderer/ipc'
import { popup } from '@renderer/services/popup'
import { toast } from '@renderer/services/toast'
import { openExternalWebsite } from '@renderer/services/website'
import { openZhishuRecharge } from '@renderer/services/zhishuAppPage'
import { cn } from '@renderer/utils/style'

import { useZhishuAccount } from './useZhishuAccount'

const logger = loggerService.withContext('ZhishuAccountSettings')

/**
 * Settings → Zhishu account. Replaces the upstream provider settings: the only provider is the
 * signed-in site, so the page shows the account, its balance and links to where top-ups and sign-ins are managed. The
 * avatar and nickname are here too, in place of the upstream profile page.
 */
export function ZhishuAccountSettings() {
  const { t } = useTranslation()
  const { theme } = useTheme()
  const navigate = useNavigate()
  const { status, logout, refreshModels, showSyncFailure } = useZhishuAccount()
  // Spending changes the balance while the app is open; coming back to the window reads it again.
  const balance = useSWR(status?.loggedIn ? 'zhishu/balance' : null, () => ipcApi.request('zhishu.get_balance'))
  const spend = useSWR(status?.loggedIn ? 'zhishu/spend' : null, () => ipcApi.request('zhishu.get_spend'))
  const { gift, claiming, claim: claimGift } = useZhishuSetupGift(status?.loggedIn === true)
  const [refreshing, setRefreshing] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const site = status?.site ?? ''

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      await refreshModels()
      toast.success(t('zhishu.account.models_refreshed'))
    } catch (error) {
      logger.warn('Refreshing Zhishu models failed', error as Error)
      void showSyncFailure(error, () => void handleRefresh())
    } finally {
      setRefreshing(false)
    }
  }

  const handleLogout = async () => {
    // People sign out to hand the computer over; the chats do not go with the account.
    const confirmed = await popup.confirm({
      title: t('zhishu.account.logout_confirm_title'),
      content: t('zhishu.account.logout_confirm_content'),
      okText: t('zhishu.account.logout'),
      okButtonProps: { danger: true },
      centered: true
    })
    if (!confirmed) return
    setLoggingOut(true)
    try {
      await logout()
    } finally {
      setLoggingOut(false)
    }
  }

  let balanceText = balance.data?.display || t('zhishu.account.balance_unavailable')
  if (!balance.data && !balance.error) balanceText = '…'
  const teamMember = balance.data?.teamMember === true
  // Nobody is asked to top up while the gift below is still to be claimed.
  const showLow = balance.data?.low === true && (teamMember || gift?.status !== 'available')
  // Vouchers show only on a site that has them on and reports them (0 included).
  const imageCredits = balance.data?.imageCreditsEnabled ? balance.data.imageCredits : null

  return (
    <SettingsContentColumn theme={theme}>
      <UserProfileEditor />
      <SettingGroup theme={theme}>
        <SettingRow className="gap-3">
          <SettingRowTitle>{t('zhishu.account.user')}</SettingRowTitle>
          <span className="truncate text-muted-foreground text-sm">{status?.userName ?? ''}</span>
        </SettingRow>
        <Divider className="my-3" />
        <SettingRow className="gap-3">
          <SettingRowTitle>{t('zhishu.account.site')}</SettingRowTitle>
          <span className="truncate text-muted-foreground text-sm">{site}</span>
        </SettingRow>
        <Divider className="my-3" />
        <SettingRow className="gap-3">
          <SettingRowTitle>{t('zhishu.account.balance')}</SettingRowTitle>
          <div className="flex items-center gap-2">
            <span className={cn('text-sm tabular-nums', balance.data?.low ? 'text-warning' : 'text-foreground')}>
              {balanceText}
            </span>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t('common.refresh')}
              disabled={balance.isValidating}
              onClick={() => {
                void balance.mutate()
                void spend.mutate()
              }}>
              <RefreshCw size={14} className={balance.isValidating ? 'animate-spin' : undefined} />
            </Button>
            {!teamMember && (
              <Button size="sm" variant="outline" onClick={() => void openZhishuRecharge()}>
                {t('zhishu.account.recharge')}
              </Button>
            )}
          </div>
        </SettingRow>
        {status?.spendLimitReached && <ZhishuSpendLimitNotice className="mt-1.5" />}
        {(showLow || teamMember) && (
          <p className="mt-1.5 text-right text-muted-foreground text-xs">
            {t(
              showLow
                ? teamMember
                  ? 'zhishu.account.low_hint_team'
                  : 'zhishu.account.low_hint'
                : 'zhishu.account.team_shared'
            )}
          </p>
        )}
        {imageCredits !== null && (
          <>
            <Divider className="my-3" />
            <SettingRow className="gap-3">
              <SettingRowTitle>{t('zhishu.account.image_credits_title')}</SettingRowTitle>
              <span className="text-foreground text-sm tabular-nums">
                {t('zhishu.account.image_credits_count', { number: imageCredits })}
              </span>
            </SettingRow>
          </>
        )}
        {(gift?.status === 'available' || gift?.status === 'pending') && (
          <>
            <Divider className="my-3" />
            <SettingRow className="gap-3">
              <SettingRowTitle>{t('zhishu.gift.title', { amount: gift.amountDisplay })}</SettingRowTitle>
              {gift.status === 'available' ? (
                <Button size="sm" loading={claiming} onClick={() => void claimGift()}>
                  {t('zhishu.gift.claim')}
                </Button>
              ) : (
                <span className="text-muted-foreground text-xs">
                  {t('zhishu.gift.pending', { date: new Date(gift.deadline * 1000).toLocaleDateString() })}
                </span>
              )}
            </SettingRow>
          </>
        )}
        <Divider className="my-3" />
        <SettingRow className="gap-3">
          <SettingRowTitle>{t('zhishu.account.usage')}</SettingRowTitle>
          <div className="flex items-center gap-2">
            {spend.data?.today || spend.data?.month ? (
              <span className="text-muted-foreground text-sm tabular-nums">
                {t('zhishu.account.spend', { today: spend.data.today, month: spend.data.month })}
              </span>
            ) : null}
            <Button size="sm" variant="outline" onClick={() => void openExternalWebsite(`${site}/usage-logs`)}>
              {t('zhishu.account.open_site')}
            </Button>
          </div>
        </SettingRow>
        <Divider className="my-3" />
        <SettingRow className="gap-3">
          <SettingRowTitle>{t('zhishu.account.keys')}</SettingRowTitle>
          <Button size="sm" variant="outline" onClick={() => void openExternalWebsite(`${site}/keys`)}>
            {t('zhishu.account.open_site')}
          </Button>
        </SettingRow>
        <p className="mt-1.5 text-muted-foreground text-xs">{t('zhishu.account.keys_hint')}</p>
        <Divider className="my-3" />
        <SettingRow className="gap-3">
          <SettingRowTitle>{t('zhishu.account.models')}</SettingRowTitle>
          <Button size="sm" variant="outline" loading={refreshing} onClick={() => void handleRefresh()}>
            {t('zhishu.account.refresh_models')}
          </Button>
        </SettingRow>
      </SettingGroup>
      <SettingGroup theme={theme}>
        <SettingRow className="gap-3">
          <SettingRowTitle>{t('zhishu.backup.account_hint')}</SettingRowTitle>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void navigate({ to: '/settings/data', search: { panel: 'local_backup' } })}>
            {t('zhishu.backup.open_settings')}
          </Button>
        </SettingRow>
        <Divider className="my-3" />
        <SettingRow className="gap-3">
          <SettingRowTitle>{t('zhishu.account.logout_hint')}</SettingRowTitle>
          <Button size="sm" variant="destructive" loading={loggingOut} onClick={() => void handleLogout()}>
            {t('zhishu.account.logout')}
          </Button>
        </SettingRow>
      </SettingGroup>
    </SettingsContentColumn>
  )
}
