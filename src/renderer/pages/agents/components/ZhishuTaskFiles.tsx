import { FolderOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'
import { useOptionalMessageListActions } from '@renderer/components/chat/messages/MessageListProvider'
import { MessageFileCards } from '@renderer/components/chat/messages/tools/agent/ReportArtifacts'
import { ipcApi } from '@renderer/ipc'

import { useZhishuTaskFiles } from '../useZhishuTaskFiles'
import type { ZhishuTaskTurn } from '../zhishuTaskTurn'

interface Props {
  sessionId: string
  turn: ZhishuTaskTurn
  folder?: string
  /** The app made this folder for the task, so every file in it is the agent's. */
  isAppFolder: boolean
  isCodingTool: boolean
}

/**
 * Zhishu build: the files of the last turn, below its answer. In a folder of the user's own, other apps may have saved
 * files meanwhile, and the label then only says that they changed.
 */
export function ZhishuTaskFiles({ sessionId, turn, folder, isAppFolder, isCodingTool }: Props) {
  const { t } = useTranslation()
  const actions = useOptionalMessageListActions()
  const files = useZhishuTaskFiles({ sessionId, folder, isCodingTool }, turn.period ? [turn.period] : [], turn.reported)
  if (files.length === 0) return null

  return (
    <MessageFileCards
      files={files}
      label={t(isAppFolder ? 'zhishu.task_files.made' : 'zhishu.task_files.changed')}
      action={
        folder ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={() =>
              void ipcApi
                .request('system.shell.open_path', folder)
                .catch(() => actions?.notifyError?.(t('chat.input.tools.open_file_error', { path: folder })))
            }>
            <FolderOpen aria-hidden />
            {t('zhishu.task_files.open_folder')}
          </Button>
        ) : undefined
      }
    />
  )
}
