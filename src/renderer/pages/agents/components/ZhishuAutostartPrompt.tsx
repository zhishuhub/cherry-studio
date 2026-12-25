import { useEffect, useEffectEvent, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { loggerService } from '@logger'
import { useDataChange, useQuery } from '@renderer/data/hooks/useDataApi'
import { usePreference } from '@renderer/data/hooks/usePreference'
import { popup } from '@renderer/services/popup'
import { toast } from '@renderer/services/toast'

const logger = loggerService.withContext('ZhishuAutostartPrompt')

/** Several tabs can watch at once, and a hidden one only sees the new task when it shows again. */
let asked = false

/**
 * Zhishu build: a scheduled task only runs while the app is open, so the first one, added in the form or by an agent,
 * offers to start the app with the computer. Shows nothing itself.
 */
export function ZhishuAutostartPrompt() {
  const { t } = useTranslation()
  const [launchOnBoot, setLaunchOnBoot] = usePreference('app.launch_on_boot')
  const { data, refetch } = useQuery('/agent-tasks', { query: { limit: 1 } })
  useDataChange('/agent-tasks', () => void refetch())
  const total = data?.total
  const previousTotalRef = useRef<number | undefined>(undefined)

  const ask = useEffectEvent(async () => {
    if (asked || launchOnBoot) return
    asked = true
    const confirmed = await popup.confirm({
      title: t('zhishu.autostart.title'),
      content: t('zhishu.autostart.description'),
      okText: t('zhishu.autostart.confirm'),
      cancelText: t('zhishu.autostart.cancel'),
      centered: true
    })
    if (!confirmed) return
    try {
      await setLaunchOnBoot(true)
      toast.success(t('zhishu.autostart.done'))
    } catch (error) {
      logger.error('Turning on launch at startup failed', error as Error)
      toast.error(t('zhishu.autostart.failed'))
    }
  })

  useEffect(() => {
    if (total === undefined) return
    const previousTotal = previousTotalRef.current
    previousTotalRef.current = total
    if (previousTotal === 0 && total === 1) void ask()
  }, [total])

  return null
}
