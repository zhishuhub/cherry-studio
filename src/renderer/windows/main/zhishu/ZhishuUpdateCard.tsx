import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'
import { useCache } from '@data/hooks/useCache'
import { loggerService } from '@logger'
import { useZhishuUpdateNotice } from '@renderer/hooks/useZhishuUpdateNotice'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'
import { openZhishuAppPage } from '@renderer/services/zhishuAppPage'
import { confirmZhishuRestart } from '@renderer/services/zhishuRestart'
import { isWin } from '@renderer/utils/platform'

const logger = loggerService.withContext('ZhishuUpdateCard')
// Same cadence as the main process's update check on Windows.
const SITE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000
const MAX_CHANGES = 3

/**
 * Tells the user about a new version without getting in the way: a card above the composer's corner. "Later"
 * folds it into a labelled button in the tab bar until the update is installed; it is back after the next start.
 */
export default function ZhishuUpdateCard() {
  const { t } = useTranslation()
  const { notice, postponed, setPostponed } = useZhishuUpdateNotice()
  const [, setSiteUpdate] = useCache('zhishu.site_update')
  const [restarting, setRestarting] = useState(false)

  // Windows is checked and downloaded by the main process; macOS only learns here that the site lists a newer version.
  useEffect(() => {
    if (isWin) return
    const check = async () => {
      try {
        const info = await ipcApi.request('zhishu.check_update')
        if (info.updateAvailable) setSiteUpdate({ version: info.latest, changelog: info.changelog })
      } catch (error) {
        logger.warn('Checking for a newer version failed', error as Error)
      }
    }
    void check()
    const timer = setInterval(() => void check(), SITE_CHECK_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [setSiteUpdate])

  if (!notice || postponed) return null

  const changes = notice.changelog
    .split('\n')
    .map((line) => line.replace(/^\s*[-*]\s+/, '').trim())
    .filter((line) => line && !line.startsWith('#'))
    .slice(0, MAX_CHANGES)

  const restart = async () => {
    setRestarting(true)
    try {
      if (!(await confirmZhishuRestart())) {
        setRestarting(false)
        setPostponed(true)
        return
      }
      await ipcApi.request('app.updater.quit_and_install')
    } catch (error) {
      logger.error('Installing the update failed', error as Error)
      setRestarting(false)
      toast.error(t('settings.about.updateError'))
    }
  }

  const download = () => {
    setPostponed(true)
    void openZhishuAppPage().catch((error: unknown) => logger.error('Opening the app page failed', error as Error))
  }

  return (
    <div
      role="status"
      className="fixed right-4 bottom-36 z-40 w-80 rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-lg">
      <div className="font-medium text-sm">
        {isWin ? t('zhishu.update.title_downloaded') : t('zhishu.update.title_available')}
      </div>
      <div className="mt-0.5 text-muted-foreground text-xs">v{notice.version}</div>
      {changes.length > 0 && (
        <ul className="mt-2 space-y-1 text-[13px] leading-5">
          {changes.map((change) => (
            <li key={change} className="line-clamp-2">
              {change}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <Button size="sm" variant="outline" disabled={restarting} onClick={() => setPostponed(true)}>
          {t('zhishu.update.later')}
        </Button>
        {isWin ? (
          <Button size="sm" loading={restarting} onClick={() => void restart()}>
            {t('zhishu.update.restart')}
          </Button>
        ) : (
          <Button size="sm" onClick={download}>
            {t('zhishu.update.download')}
          </Button>
        )}
      </div>
    </div>
  )
}
