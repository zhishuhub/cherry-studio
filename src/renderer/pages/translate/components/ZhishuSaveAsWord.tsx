import { FileText } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'
import { loggerService } from '@logger'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'

import { toWordMarkdown } from '../zhishuWordMarkdown'

const logger = loggerService.withContext('ZhishuSaveAsWord')

/** Zhishu build: the translation as a Word file; the user picks where it goes, the source file stays as it is. */
export function ZhishuSaveAsWord({ text, disabled }: { text: string; disabled: boolean }) {
  const { t } = useTranslation()
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    try {
      const saved = await ipcApi.request('export.word.from_markdown', {
        markdown: toWordMarkdown(text),
        fileName: t('zhishu.translate.word_file_name')
      })
      if (saved) toast.success(t('common.saved'))
    } catch (error) {
      logger.error('Failed to save the translation as Word', error as Error)
      toast.error(t('zhishu.translate.word_save_failed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="ml-2"
      disabled={disabled || saving}
      aria-busy={saving}
      onClick={() => void save()}>
      <FileText className="size-3.5" />
      {t('zhishu.translate.save_word')}
    </Button>
  )
}
