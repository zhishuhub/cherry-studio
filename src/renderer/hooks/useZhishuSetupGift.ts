import { useCallback, useState } from 'react'
import useSWR from 'swr'

import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'
import { claimZhishuSetupGift } from '@renderer/services/zhishuOutOfBalance'

/** The site's one-time gift for finishing a one-click setup, and claiming it (refreshes the shown balance). */
export function useZhishuSetupGift(loggedIn: boolean) {
  const gift = useSWR(loggedIn ? 'zhishu/setup-gift' : null, () => ipcApi.request('zhishu.get_setup_gift'))
  const [claiming, setClaiming] = useState(false)

  const claim = useCallback(async (options?: { announce?: boolean }) => {
    setClaiming(true)
    try {
      await claimZhishuSetupGift(toast, options)
    } finally {
      setClaiming(false)
    }
  }, [])

  return { gift: gift.data, claiming, claim }
}
