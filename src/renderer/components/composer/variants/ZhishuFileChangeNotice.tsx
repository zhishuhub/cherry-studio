import { FilePenLine, TriangleAlert } from 'lucide-react'
import { type ReactNode, use, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { loggerService } from '@logger'
import type { ToolCallView } from '@renderer/components/chat/messages/tools/model/toolCallView'
import { isPathInFolder } from '@renderer/components/chat/panes/zhishuFilePath'
import { ipcApi } from '@renderer/ipc'
import { expandHomeRelativePath } from '@renderer/utils/filePath'
import { cn } from '@renderer/utils/style'
import { isFileMutationToolName } from '@shared/ai/tools/cherryToolIdentity'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import { isPlainRecord, nonEmptyString } from '@shared/utils/type'

import { ZhishuApprovalFolderContext } from './zhishuApprovalFolder'

const logger = loggerService.withContext('ZhishuFileChangeNotice')

/**
 * Zhishu build: writing a file is what an agent does all day, so inside the task's folder it gets one plain sentence;
 * red is kept for files elsewhere. The path always shows. Anything else, and a write whose place is not known,
 * keeps the usual risk summary (`children`).
 */
export function ZhishuFileChangeNotice({ toolCall, children }: { toolCall: ToolCallView; children: ReactNode }) {
  const { t } = useTranslation()
  const folder = use(ZhishuApprovalFolderContext)
  const path =
    isZhishuManaged() && isFileMutationToolName(toolCall.identity.displayName) ? getWrittenPath(toolCall) : undefined
  const isOnDiskInside = useIsInsideOnDisk(path, folder)
  if (!path || !folder) return <>{children}</>

  const isOutside = !(isOnDiskInside ?? isPathInFolder(path, folder))
  const Icon = isOutside ? TriangleAlert : FilePenLine
  return (
    <div
      data-testid="zhishu-file-change-notice"
      className="mt-2 rounded-[12px] border border-border bg-background px-3 py-2 text-xs leading-4">
      <p className={cn('flex items-start gap-1.5', isOutside ? 'text-destructive' : 'text-muted-foreground')}>
        <Icon aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
        <span>{t(isOutside ? 'zhishu.approval.file_outside' : 'zhishu.approval.file_change')}</span>
      </p>
      <p className="mt-1 break-all pl-4.5 font-mono text-[11px] text-foreground">{path}</p>
    </div>
  )
}

/**
 * The path alone can't show that a folder on the way is a link leading elsewhere, which is exactly when a write that
 * is otherwise allowed asks for approval. Undefined until the disk was looked at.
 */
function useIsInsideOnDisk(path: string | undefined, folder: string | undefined): boolean | undefined {
  const [checked, setChecked] = useState<{ path: string; folder: string; isInside: boolean }>()

  useEffect(() => {
    if (!path || !folder) return
    let cancelled = false
    ipcApi.request('zhishu.is_in_task_folder', { path: expandHomeRelativePath(path), folder }).then(
      (isInside) => {
        if (!cancelled) setChecked({ path, folder, isInside })
      },
      (error) => logger.warn('Looking up where a write goes failed', { error })
    )
    return () => {
      cancelled = true
    }
  }, [folder, path])

  return checked && checked.path === path && checked.folder === folder ? checked.isInside : undefined
}

function getWrittenPath({ canonical, input }: ToolCallView): string | undefined {
  if (canonical?.kind === 'write' || canonical?.kind === 'edit' || canonical?.kind === 'multi_edit') {
    return nonEmptyString(canonical.filePath)
  }
  if (!isPlainRecord(input)) return undefined
  return nonEmptyString(input.file_path) ?? nonEmptyString(input.filePath) ?? nonEmptyString(input.notebook_path)
}
