import useSWR from 'swr'

import { ipcApi } from '@renderer/ipc'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

/** Zhishu build: the signed-in site account's name, shown until the user picks a nickname. Empty in other builds. */
export function useZhishuUserName(): string {
  // Same key and request as useZhishuAccount, so the cached status is shared.
  const { data: status } = useSWR(
    isZhishuManaged() ? 'zhishu/status' : null,
    () => ipcApi.request('zhishu.get_status', { verify: false }),
    { revalidateOnFocus: false, revalidateOnReconnect: false }
  )
  return status?.loggedIn ? status.userName : ''
}
