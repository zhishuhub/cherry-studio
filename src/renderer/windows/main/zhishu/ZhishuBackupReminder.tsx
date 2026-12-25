import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'
import { useMultiplePreferences } from '@data/hooks/usePreference'
import { loggerService } from '@logger'
import { useZhishuUpdateNotice } from '@renderer/hooks/useZhishuUpdateNotice'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'

import { answerBackupReminder, isBackupReminderDue, readBackupReminder } from './zhishuBackupAsk'

const logger = loggerService.withContext('ZhishuBackupReminder')
// The window can stay open for days, so the date is looked at again now and then.
const CHECK_INTERVAL_MS = 60 * 60 * 1000
const AUTO_BACKUP_KEYS = {
  local: 'data.backup.local.auto_sync',
  webdav: 'data.backup.webdav.auto_sync',
  nutstore: 'data.backup.nutstore.auto_sync',
  s3: 'data.backup.s3.auto_sync'
} as const
const PROBLEM_KEYS = {
  app_data: 'zhishu.backup.problem_own_folder',
  install_dir: 'zhishu.backup.problem_own_folder',
  unwritable: 'zhishu.backup.problem_unwritable'
} as const

const reminderDue = () => isBackupReminderDue(readBackupReminder(), Date.now())

/**
 * People expect a signed-in app to keep their conversations online; they exist on this computer only. After a few days
 * a card offers a daily backup with the folder already picked.
 */
export default function ZhishuBackupReminder() {
  const { t } = useTranslation()
  const [autoBackups] = useMultiplePreferences(AUTO_BACKUP_KEYS)
  const { notice, postponed } = useZhishuUpdateNotice()
  const [due, setDue] = useState(reminderDue)
  const [dir, setDir] = useState('')
  const [turningOn, setTurningOn] = useState(false)

  const updateShown = notice !== null && !postponed
  useEffect(() => {
    // The update card sits in the same corner: after it is closed this one waits for the next look, not a moment.
    if (updateShown) {
      setDue(false)
      return
    }
    const timer = setInterval(() => setDue(reminderDue()), CHECK_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [updateShown])

  const wanted = due && !updateShown && !Object.values(autoBackups).some(Boolean)

  useEffect(() => {
    if (!wanted || dir) return
    let active = true
    ipcApi
      .request('zhishu.suggest_backup_dir')
      .then((suggested) => {
        if (active) setDir(suggested)
      })
      .catch((error: unknown) => logger.warn('Finding a folder for backups failed', error as Error))
    return () => {
      active = false
    }
  }, [dir, wanted])

  if (!wanted || !dir) return null

  const later = () => {
    answerBackupReminder(false)
    setDue(false)
  }

  const pickDir = async () => {
    try {
      const picked = await ipcApi.request('file.select_folder', {
        title: t('settings.data.local.directory.select_title'),
        canCreateDirectory: true
      })
      if (picked) setDir(picked)
    } catch (error) {
      logger.warn('Picking a backup folder failed', error as Error)
    }
  }

  const turnOn = async () => {
    setTurningOn(true)
    try {
      const result = await ipcApi.request('zhishu.turn_on_auto_backup', { dir })
      if (result !== 'ok') {
        toast.error(t(PROBLEM_KEYS[result]))
        return
      }
      answerBackupReminder(true)
      setDue(false)
      toast.success(t('zhishu.backup.turned_on'))
    } catch (error) {
      logger.error('Turning on the daily backup failed', error as Error)
      toast.error(t('zhishu.backup.turn_on_failed'))
    } finally {
      setTurningOn(false)
    }
  }

  return (
    <div
      role="status"
      className="fixed right-4 bottom-36 z-40 w-80 rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-lg">
      <div className="font-medium text-sm">{t('zhishu.backup.reminder_title')}</div>
      <p className="mt-1.5 text-[13px] text-muted-foreground leading-5">{t('zhishu.backup.reminder_text')}</p>
      <div className="mt-2 flex items-center gap-1 text-muted-foreground text-xs">
        <span className="min-w-0 truncate" title={dir}>
          {t('zhishu.backup.reminder_dir', { dir })}
        </span>
        <Button
          size="sm"
          variant="link"
          className="shrink-0 px-1 underline"
          disabled={turningOn}
          onClick={() => void pickDir()}>
          {t('zhishu.backup.change_dir')}
        </Button>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button size="sm" variant="outline" disabled={turningOn} onClick={later}>
          {t('zhishu.backup.later')}
        </Button>
        <Button size="sm" loading={turningOn} onClick={() => void turnOn()}>
          {t('zhishu.backup.turn_on')}
        </Button>
      </div>
    </div>
  )
}
