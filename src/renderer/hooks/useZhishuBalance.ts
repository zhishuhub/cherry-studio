import { useCallback, useEffect } from 'react'
import useSWR from 'swr'

import { ipcApi } from '@renderer/ipc'
import { rememberZhishuTeamMember } from '@renderer/services/zhishuAppPage'

/**
 * Zhishu build: the signed-in account's balance and image vouchers, shared by every place that shows them
 * (the session pane card, the chat top-bar chip, the account menu, the top-up dialog, the painting page). One SWR
 * key each, so they read the site once and a top-up refreshes them all. Only places that show spend pass
 * `spend: true`; the rest leave the spend request alone.
 */
export function useZhishuBalance({ spend: withSpend = false }: { spend?: boolean } = {}) {
  // Same key and request as useZhishuAccount, so the cached status is shared.
  const { data: status } = useSWR('zhishu/status', () => ipcApi.request('zhishu.get_status', { verify: false }), {
    revalidateOnFocus: false,
    revalidateOnReconnect: false
  })
  const loggedIn = status?.loggedIn === true
  // Spending changes the balance while the app is open: main sends it after every answer (see ZhishuBalanceWatcher),
  // and coming back to the window reads it again. A failed read keeps the last one.
  const balance = useSWR(loggedIn ? 'zhishu/balance' : null, () => ipcApi.request('zhishu.get_balance'))
  const spend = useSWR(loggedIn && withSpend ? 'zhishu/spend' : null, () => ipcApi.request('zhishu.get_spend'))
  const { mutate: mutateBalance } = balance
  const { mutate: mutateSpend } = spend
  const refresh = useCallback(() => {
    void mutateBalance()
    if (withSpend) void mutateSpend()
  }, [mutateBalance, mutateSpend, withSpend])

  // Error toasts (outside React) need to know whether this account may top up; signed out it is unknown again.
  const teamMember = balance.data?.teamMember
  useEffect(() => {
    rememberZhishuTeamMember(loggedIn && teamMember !== undefined ? teamMember : null)
  }, [loggedIn, teamMember])

  return { status, loggedIn, balance, spend, refresh }
}
