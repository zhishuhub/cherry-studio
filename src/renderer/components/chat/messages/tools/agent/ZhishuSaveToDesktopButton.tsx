import { Download } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'
import { loggerService } from '@logger'
import { ipcApi } from '@renderer/ipc'
import { AbsoluteFilePathSchema } from '@shared/types/file'

import { useOptionalMessageListActions } from '../../MessageListProvider'

const logger = loggerService.withContext('ZhishuSaveToDesktopButton')

/** Zhishu build: puts a copy where everyone looks first; the agent's own folder is deep in the app data. */
export function ZhishuSaveToDesktopButton({ path, fileName }: { path: string; fileName: string }) {
  const { t } = useTranslation()
  const actions = useOptionalMessageListActions()
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    try {
      const { status, name } = await ipcApi.request('zhishu.save_to_desktop', {
        path: AbsoluteFilePathSchema.parse(path)
      })
      if (status === 'saved') actions?.notifySuccess?.(t('zhishu.task_files.saved', { name }))
      else if (status === 'already') actions?.notifySuccess?.(t('zhishu.task_files.already_saved'))
      else if (status === 'missing') actions?.notifyError?.(t('zhishu.task_files.missing', { name }))
      else actions?.notifyError?.(t('zhishu.task_files.not_file'))
    } catch (error) {
      logger.warn('Saving a file to the desktop failed', { error })
      actions?.notifyError?.(t('zhishu.task_files.save_failed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      loading={saving}
      aria-label={`${t('zhishu.task_files.save')} ${fileName}`}
      onClick={() => void save()}
      className="mr-1.5 rounded-lg">
      {!saving && <Download aria-hidden className="text-muted-foreground" size={14} />}
      {t('zhishu.task_files.save')}
    </Button>
  )
}
