import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR, { useSWRConfig } from 'swr'

import { loggerService } from '@logger'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import { IpcError } from '@shared/ipc/errors/IpcError'
import { zhishuErrorCodes } from '@shared/ipc/errors/zhishu'

const logger = loggerService.withContext('ZhishuCheckin')

const NO_REWARD_KEYS: Record<string, string> = {
  repeat: 'zhishu.checkin.no_reward_repeat',
  budget: 'zhishu.checkin.no_reward_budget'
}

/** The copy for a check-in that got no reward, by the site's reason. */
export function zhishuNoRewardKey(blockReason: string): string {
  return NO_REWARD_KEYS[blockReason] ?? 'zhishu.checkin.no_reward'
}

/**
 * Zhishu build: the site's daily check-in, shared by the balance card, the account menu and the avatar dot. `checkin`
 * is null while it is unknown and on a site or account without one. Whether today is checked in is only ever the
 * site's answer: it is asked again when the site's day turns and when the user comes back to the window, which also
 * covers a computer that slept through midnight.
 */
export function useZhishuCheckin() {
  const { t } = useTranslation()
  const { mutate } = useSWRConfig()
  // Same key and request as useZhishuAccount, so the cached status is shared.
  const { data: status } = useSWR(
    isZhishuManaged() ? 'zhishu/status' : null,
    () => ipcApi.request('zhishu.get_status', { verify: false }),
    { revalidateOnFocus: false, revalidateOnReconnect: false }
  )
  const { data, mutate: mutateCheckin } = useSWR(status?.loggedIn ? 'zhishu/checkin' : null, () =>
    ipcApi.request('zhishu.get_checkin')
  )
  useEffect(() => {
    if (!data?.nextDayIn) return
    const timer = setTimeout(() => void mutateCheckin(), (data.nextDayIn + 1) * 1000)
    return () => clearTimeout(timer)
  }, [data, mutateCheckin])
  const [signing, setSigning] = useState(false)
  const checkin = data?.enabled ? data : null

  const checkIn = useCallback(async () => {
    setSigning(true)
    try {
      const next = await ipcApi.request('zhishu.check_in')
      if (next.todayReward) toast.success(t('zhishu.checkin.done_reward', { amount: next.todayReward }))
      else toast.success(next.blockReason ? t(zhishuNoRewardKey(next.blockReason)) : t('zhishu.checkin.done'))
      await mutateCheckin(next, { revalidate: false })
      void mutate('zhishu/balance')
    } catch (error) {
      logger.warn('Zhishu check-in failed', error as Error)
      const code = error instanceof IpcError ? error.code : ''
      let fallback = 'zhishu.error.network'
      if (code === zhishuErrorCodes.TOO_MANY_ATTEMPTS) fallback = 'zhishu.error.too_many'
      if (code === zhishuErrorCodes.SIGNED_OUT) fallback = 'zhishu.error.signed_out'
      toast.error((error instanceof Error && error.message) || t(fallback))
      void mutateCheckin()
    } finally {
      setSigning(false)
    }
  }, [mutate, mutateCheckin, t])

  return { checkin, due: checkin !== null && !checkin.checkedInToday, signing, checkIn }
}
