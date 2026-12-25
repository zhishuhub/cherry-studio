import {
  getReportArtifactsViewModel,
  isReportArtifactsToolResponse,
  type ReportArtifactView
} from '@renderer/components/chat/messages/tools/agent/ReportArtifacts'
import { projectToolCall } from '@renderer/components/chat/messages/tools/model/projectToolCall'
import { toComparablePath } from '@renderer/components/chat/panes/zhishuFilePath'
import { type MessagePartRows, messagePartsAt } from '@renderer/utils/message/messagePartRows'
import type { CherryUIMessage } from '@shared/data/types/message'

/** Files can land on disk just before the reply is recorded as started and just after it ended. */
const START_MARGIN_MS = 2_000
const END_MARGIN_MS = 5_000

/** When the agent worked, in Unix ms. */
export interface ZhishuWorkPeriod {
  since: number
  until: number
}

export interface ZhishuTaskTurn {
  anchorId: string
  /** Undefined when the messages carry no times. */
  period?: ZhishuWorkPeriod
  /** Files the agent itself said it made. */
  reported: readonly ReportArtifactView[]
  reportedCallIds: ReadonlySet<string>
}

/**
 * The finished turn that ends at `anchorId`: the replies since the last user message, because background work
 * can add a reply of its own. Null while the turn still runs, and for history imported from another app.
 */
export function findZhishuTaskTurn({
  messages,
  rows,
  anchorId,
  liveMessageIds
}: {
  messages: readonly CherryUIMessage[]
  rows: MessagePartRows
  anchorId: string
  liveMessageIds?: readonly string[]
}): ZhishuTaskTurn | null {
  const replies = findFinishedReplies(messages, anchorId, liveMessageIds)
  if (!replies) return null

  const calls = replies
    .flatMap((message) => messagePartsAt(rows, message.id) ?? message.parts)
    .flatMap((part) => {
      const view = projectToolCall(part)
      return view && isReportArtifactsToolResponse(view) ? [view] : []
    })

  return {
    anchorId,
    period: getWorkPeriod(replies),
    reported: getReportArtifactsViewModel(calls)?.artifacts ?? [],
    reportedCallIds: new Set(calls.map(({ identity }) => identity.toolCallId))
  }
}

/** When the agent worked on each finished turn of the task, oldest first. */
export function findZhishuWorkPeriods(messages: readonly CherryUIMessage[]): ZhishuWorkPeriod[] {
  const lastReplies = messages.filter(
    ({ role }, index) => role === 'assistant' && messages[index + 1]?.role !== 'assistant'
  )
  return lastReplies.flatMap(({ id }) => {
    const replies = findFinishedReplies(messages, id)
    return (replies && getWorkPeriod(replies)) ?? []
  })
}

function findFinishedReplies(
  messages: readonly CherryUIMessage[],
  anchorId: string,
  liveMessageIds: readonly string[] = []
): CherryUIMessage[] | null {
  const replies: CherryUIMessage[] = []
  let index = messages.findLastIndex(({ id }) => id === anchorId)
  for (; index >= 0 && messages[index].role !== 'user'; index -= 1) {
    const message = messages[index]
    if (message.role !== 'assistant') continue
    const { status, provenance } = message.metadata ?? {}
    if (status === 'pending' || provenance || liveMessageIds.includes(message.id)) return null
    replies.unshift(message)
  }
  return replies.length > 0 ? replies : null
}

function getWorkPeriod(replies: readonly CherryUIMessage[]): ZhishuWorkPeriod | undefined {
  const starts = replies.flatMap(({ metadata }) =>
    times(metadata?.stats?.runtimeTiming?.startedAt, parseTime(metadata?.createdAt))
  )
  // The row's update time is only a stand-in: bookkeeping can move it long after the reply ended.
  const ends = replies.flatMap(({ metadata }) =>
    times(metadata?.stats?.runtimeTiming?.completedAt ?? parseTime(metadata?.updatedAt))
  )
  if (starts.length === 0 || ends.length === 0) return undefined
  return { since: Math.min(...starts) - START_MARGIN_MS, until: Math.max(...ends) + END_MARGIN_MS }
}

/** The files the agent named first, then the ones found in the folder; a file named both ways shows up once. */
export function mergeZhishuTaskFiles(
  reported: readonly ReportArtifactView[],
  changed: readonly string[],
  folder: string | undefined
): ReportArtifactView[] {
  const seen = new Set<string>()
  return [...reported, ...changed.map((path) => ({ path }))].filter(({ path }) => {
    const key = toComparablePath(path, folder)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function parseTime(value: string | undefined): number | undefined {
  return value === undefined ? undefined : Date.parse(value)
}

function times(...values: (number | undefined)[]): number[] {
  return values.filter((value): value is number => value !== undefined && Number.isFinite(value))
}
