import { useCallback } from 'react'
import useSWR, { mutate as mutateKey } from 'swr'

import { useInvalidateCache } from '@data/hooks/useDataApi'
import { ipcApi } from '@renderer/ipc'
import { rememberZhishuTeamMember } from '@renderer/services/zhishuAppPage'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import type { ZhishuStatus } from '@shared/ipc/schemas/zhishu'

import {
  hasPendingZhishuSignIn,
  loginToZhishu,
  loginToZhishuWithCode,
  loginToZhishuWithPassword,
  prepareZhishuAccount,
  refreshZhishuAccountModels,
  showZhishuSyncFailure
} from './zhishuAccount'

const STATUS_KEY = 'zhishu/status'

/** The next account must not see this one's balance, vouchers, check-in or team flag while its own load. */
async function forgetAccount(): Promise<void> {
  await Promise.all([
    mutateKey('zhishu/balance', undefined, { revalidate: false }),
    mutateKey('zhishu/spend', undefined, { revalidate: false }),
    mutateKey('zhishu/checkin', undefined, { revalidate: false })
  ])
  rememberZhishuTeamMember(null)
}

/** The signed-in Zhishu account, shared by the login gate, settings and about pages. */
export function useZhishuAccount() {
  const managed = isZhishuManaged()
  const {
    data: status,
    error,
    mutate
  } = useSWR(
    managed ? STATUS_KEY : null,
    () => ipcApi.request('zhishu.get_status', { verify: false }),
    // The status only changes through this hook; refetching on focus would race the sign-in flow.
    { revalidateOnFocus: false, revalidateOnReconnect: false }
  )
  const invalidate = useInvalidateCache()

  const login = useCallback(
    async (site: string): Promise<ZhishuStatus> => {
      const next = await loginToZhishu(site)
      await mutate(next, { revalidate: false })
      return next
    },
    [mutate]
  )

  const loginWithPassword = useCallback(
    async (site: string, username: string, password: string): Promise<ZhishuStatus> => {
      const next = await loginToZhishuWithPassword(site, username, password)
      await mutate(next, { revalidate: false })
      return next
    },
    [mutate]
  )

  const loginWithCode = useCallback(
    async (code: string): Promise<ZhishuStatus> => {
      const next = await loginToZhishuWithCode(code)
      await mutate(next, { revalidate: false })
      return next
    },
    [mutate]
  )

  const logout = useCallback(async () => {
    const next = await ipcApi.request('zhishu.logout')
    await mutate(next, { revalidate: false })
    await forgetAccount()
    await invalidate(true)
  }, [invalidate, mutate])

  /** Asks the site whether the key still works; a revoked key brings back the login page. */
  const verify = useCallback(async () => {
    const next = await ipcApi.request('zhishu.get_status', { verify: true })
    await mutate(next, { revalidate: false })
    if (!next.loggedIn) await forgetAccount()
    return next
  }, [mutate])

  /** Models and defaults for the signed-in account; providers, models and defaults change behind the caches. */
  const prepare = useCallback(async () => {
    await prepareZhishuAccount()
    await invalidate(true)
  }, [invalidate])

  /** 「刷新模型列表」: models, defaults and clean-up as on start; defaults can also move assistants and agents. */
  const refreshModels = useCallback(async () => {
    try {
      await refreshZhishuAccountModels()
    } catch (error) {
      // A revoked key also fails here; checking it brings back the login page in that case.
      void verify().catch(() => undefined)
      throw error
    }
    await invalidate(true)
  }, [invalidate, verify])

  const cancelLogin = useCallback(() => ipcApi.request('zhishu.cancel_login'), [])

  /** Takes a status the main process pushed (the site stopped accepting the key). */
  const applyStatus = useCallback(
    async (next: ZhishuStatus) => {
      await mutate(next, { revalidate: false })
      if (!next.loggedIn) await forgetAccount()
    },
    [mutate]
  )

  return {
    managed,
    status,
    error,
    login,
    loginWithPassword,
    loginWithCode,
    logout,
    verify,
    prepare,
    refreshModels,
    cancelLogin,
    applyStatus,
    hasPendingSignIn: hasPendingZhishuSignIn,
    showSyncFailure: showZhishuSyncFailure
  }
}
