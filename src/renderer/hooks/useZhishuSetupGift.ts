import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR, { useSWRConfig } from 'swr'

import { loggerService } from '@logger'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'

const logger = loggerService.withContext('ZhishuSetupGift')

/** The site's one-time gift for finishing a one-click setup, and claiming it (refreshes the shown balance). */
export function useZhishuSetupGift(loggedIn: boolean) {
  const { t } = useTranslation()
  const { mutate } = useSWRConfig()
  const gift = useSWR(loggedIn ? 'zhishu/setup-gift' : null, () => ipcApi.request('zhishu.get_setup_gift'))
  const [claiming, setClaiming] = useState(false)

  const claim = useCallback(async () => {
    setClaiming(true)
    try {
      const next = await ipcApi.request('zhishu.claim_setup_gift')
      toast.success(t('zhishu.gift.claimed', { amount: next.amountDisplay }))
      await gift.mutate(next, { revalidate: false })
      void mutate('zhishu/balance')
    } catch (error) {
      logger.warn('Claiming the Zhishu setup gift failed', error as Error)
      toast.error(error instanceof Error && error.message ? error.message : t('zhishu.error.network'))
      void gift.mutate()
    } finally {
      setClaiming(false)
    }
  }, [gift, mutate, t])

  return { gift: gift.data, claiming, claim }
}
