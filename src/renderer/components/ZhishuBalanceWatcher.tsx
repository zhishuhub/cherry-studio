import { useEffect } from 'react'
import { useSWRConfig } from 'swr'

import { useZhishuBalance } from '@renderer/hooks/useZhishuBalance'
import { useZhishuSetupGift } from '@renderer/hooks/useZhishuSetupGift'
import { useIpcOn } from '@renderer/ipc'
import { rememberZhishuSetupGift } from '@renderer/services/zhishuOutOfBalance'

/**
 * Zhishu build: mounted once in each window and shows nothing. Takes the balance main reads after every task into the
 * cache every balance display shares, and keeps the balance and the new user gift read on pages without them: error
 * toasts go by both, so that a team member is told to ask the team's admin, and a gift comes before paying.
 */
export default function ZhishuBalanceWatcher() {
  const { mutate } = useSWRConfig()
  const { loggedIn } = useZhishuBalance()
  const { gift } = useZhishuSetupGift(loggedIn)
  useEffect(() => {
    rememberZhishuSetupGift(gift ?? null)
    return () => rememberZhishuSetupGift(null)
  }, [gift])
  useIpcOn('zhishu.balance_changed', (balance) => {
    void mutate('zhishu/balance', balance, { revalidate: false })
    void mutate('zhishu/spend')
  })
  useIpcOn('zhishu.status_changed', (status) => void mutate('zhishu/status', status, { revalidate: false }))
  return null
}
