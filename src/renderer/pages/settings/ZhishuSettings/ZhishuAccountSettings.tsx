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
import { useTheme } from '@renderer/hooks/useTheme'
import { useZhishuSetupGift } from '@renderer/hooks/useZhishuSetupGift'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'
import { openExternalWebsite } from '@renderer/services/website'

import { useZhishuAccount } from './useZhishuAccount'

const logger = loggerService.withContext('ZhishuAccountSettings')

/**
 * Settings → Zhishu account. Replaces the upstream provider settings: the only provider is the
 * signed-in site, so the page shows the account, its balance and links to where limits and top-ups live.
 */
export function ZhishuAccountSettings() {
  const { t } = useTranslation()
  const { theme } = useTheme()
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
      showSyncFailure(error, () => void handleRefresh())
    } finally {
      setRefreshing(false)
    }
  }

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await logout()
    } finally {
      setLoggingOut(false)
    }
  }

  let balanceText = balance.data?.display || t('zhishu.account.balance_unavailable')
  if (!balance.data && !balance.error) balanceText = '…'

  return (
    <SettingsContentColumn theme={theme}>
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
            <span className="text-foreground text-sm tabular-nums">{balanceText}</span>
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
            <Button size="sm" variant="outline" onClick={() => void openExternalWebsite(`${site}/wallet`)}>
              {t('zhishu.account.recharge')}
            </Button>
          </div>
        </SettingRow>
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
              {t('common.open')}
            </Button>
          </div>
        </SettingRow>
        <Divider className="my-3" />
        <SettingRow className="gap-3">
          <SettingRowTitle>{t('zhishu.account.keys')}</SettingRowTitle>
          <Button size="sm" variant="outline" onClick={() => void openExternalWebsite(`${site}/keys`)}>
            {t('common.open')}
          </Button>
        </SettingRow>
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
          <SettingRowTitle>{t('zhishu.account.logout_hint')}</SettingRowTitle>
          <Button size="sm" variant="destructive" loading={loggingOut} onClick={() => void handleLogout()}>
            {t('zhishu.account.logout')}
          </Button>
        </SettingRow>
      </SettingGroup>
    </SettingsContentColumn>
  )
}
