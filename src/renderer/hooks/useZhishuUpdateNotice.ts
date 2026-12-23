import { useCache } from '@data/hooks/useCache'
import { useAppUpdateState } from '@renderer/hooks/useAppUpdateState'
import { isWin } from '@renderer/utils/platform'

/**
 * Zhishu Workbench: the newer version the user can move to right now. Windows has one once its installer is
 * downloaded and only a restart is left; macOS as soon as the site lists it, to be downloaded from the site.
 * `postponed` is the user's "later", or an update dialog already asking the same question.
 */
export function useZhishuUpdateNotice() {
  const { appUpdateState, updateAppUpdateState } = useAppUpdateState()
  const [siteUpdate] = useCache('zhishu.site_update')
  const { downloaded, info, ignore, manualCheck } = appUpdateState

  let notice: { version: string; changelog: string } | null = null
  if (!isWin) {
    notice = siteUpdate
  } else if (downloaded && info) {
    notice = { version: info.version, changelog: typeof info.releaseNotes === 'string' ? info.releaseNotes : '' }
  }

  return {
    notice,
    postponed: ignore || manualCheck,
    setPostponed: (postponed: boolean) => updateAppUpdateState({ ignore: postponed, manualCheck: false })
  }
}
