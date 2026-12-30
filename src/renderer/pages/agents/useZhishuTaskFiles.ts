import { useMemo } from 'react'
import useSWR from 'swr'

import { loggerService } from '@logger'
import type { ReportArtifactView } from '@renderer/components/chat/messages/tools/agent/ReportArtifacts'
import { getPathBasename } from '@renderer/components/chat/panes/artifactPanePath'
import { ipcApi } from '@renderer/ipc'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import type { CherryUIMessage } from '@shared/data/types/message'

import type { AgentRightPaneStatus } from './components/AgentRightPane/agentRightPaneProjection'
import { findZhishuWorkPeriods, mergeZhishuTaskFiles, type ZhishuWorkPeriod } from './zhishuTaskTurn'

const logger = loggerService.withContext('ZhishuTaskFiles')
const NO_PERIODS: readonly ZhishuWorkPeriod[] = []
const NO_FILES: readonly ReportArtifactView[] = []

interface TaskFilesQuery {
  sessionId: string | undefined
  folder: string | undefined
  /** Its answers sum up the text it edited, so only the other files are looked for. */
  isCodingTool: boolean
}

/**
 * What the agent made while it worked in `periods`: the files it `reported` itself, and the ones found in the task's
 * folder, because agents often make a spreadsheet by running a script and never name it.
 */
export function useZhishuTaskFiles(
  { sessionId, folder, isCodingTool }: TaskFilesQuery,
  periods: readonly ZhishuWorkPeriod[],
  reported: readonly ReportArtifactView[]
): readonly ReportArtifactView[] {
  const since = periods.at(0)?.since
  const until = periods.at(-1)?.until
  const { data: listed } = useSWR(
    // Every finished turn makes a new key, which is kept: a list of all the turns in each would pile up in a long task.
    sessionId && since !== undefined
      ? (['zhishu.list_task_files', sessionId, !isCodingTool, periods.length, since, until] as const)
      : null,
    async ([route, id, includeText]) => ({
      sessionId: id,
      files: await ipcApi.request(route, { sessionId: id, periods: [...periods], includeText })
    }),
    {
      keepPreviousData: true,
      // Every look goes through the folder on disk, and what is saved there later does not belong to these turns.
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      shouldRetryOnError: false,
      onError: (error) => logger.warn('Listing the files of a task failed', { sessionId, error })
    }
  )
  // The overview stays mounted when the user opens another task, and what is kept meanwhile is the last one's.
  const changed = listed && listed.sessionId === sessionId ? listed.files : undefined
  return useMemo(() => mergeZhishuTaskFiles(reported, changed ?? [], folder), [changed, folder, reported])
}

/**
 * Zhishu build: the overview lists what the answers list below them, for all turns together. Other builds keep to the
 * files the agent named itself.
 */
export function useZhishuOverviewStatus(
  status: AgentRightPaneStatus,
  query: TaskFilesQuery,
  messages: readonly CherryUIMessage[]
): AgentRightPaneStatus {
  const managed = isZhishuManaged()
  const periods = useMemo(() => (managed ? findZhishuWorkPeriods(messages) : NO_PERIODS), [managed, messages])
  const files = useZhishuTaskFiles(query, periods, managed ? status.artifacts : NO_FILES)
  return useMemo(() => {
    if (!managed) return status
    const reported = new Map(status.artifacts.map((file) => [file.path, file]))
    return {
      ...status,
      artifacts: files.map(({ path }) => reported.get(path) ?? { toolCallId: path, path, name: getPathBasename(path) })
    }
  }, [files, managed, status])
}
