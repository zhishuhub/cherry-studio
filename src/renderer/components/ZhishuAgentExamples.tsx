import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { loggerService } from '@logger'
import { requestComposerPrefill } from '@renderer/components/composer/variants/shared/useComposerPrefill'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'
import { buildAgentSessionTopicId } from '@shared/ai/agentSessionTopic'
import type { AgentSessionEntity } from '@shared/data/api/schemas/agentSessions'
import { AGENT_WORKSPACE_TYPE } from '@shared/data/api/schemas/agentWorkspaces'
import { AbsoluteFilePathSchema } from '@shared/types/file'

import { ZhishuExampleCards } from './ZhishuExampleCards'
import { ZHISHU_AGENT_EXAMPLES, type ZhishuExample } from './zhishuExamples'

const logger = loggerService.withContext('ZhishuAgentExamples')

type ZhishuAgentExamplesProps = {
  session: AgentSessionEntity
  /** Moves the empty task to another folder; absent when it cannot be changed here. */
  onWorkspaceChange?: (workspaceId: string | null) => void | Promise<void>
  workspaceChanging?: boolean
}

/**
 * Zhishu build: what the built-in assistant can do, on an empty task. A folder example always asks for the folder
 * first: a new task keeps the one used last, which need not be the one to tidy up now.
 */
export default function ZhishuAgentExamples({
  session,
  onWorkspaceChange,
  workspaceChanging = false
}: ZhishuAgentExamplesProps) {
  const { t } = useTranslation()
  const [choosingFolder, setChoosingFolder] = useState(false)
  const topicId = buildAgentSessionTopicId(session.id)
  // Changing the folder remounts the composer, so the text waits until the task has moved.
  const waitingRef = useRef<{ workspaceId: string; text: string } | null>(null)
  const wasChangingRef = useRef(false)

  useEffect(() => {
    if (!waitingRef.current || waitingRef.current.workspaceId !== session.workspaceId) return
    const { text } = waitingRef.current
    waitingRef.current = null
    requestComposerPrefill(topicId, text)
  }, [session.workspaceId, topicId])

  // Runs after the effect above. A text still waiting now means the folder was not changed: dropped, so it does not
  // turn up once the task gets to that folder some other way.
  useEffect(() => {
    if (wasChangingRef.current && !workspaceChanging) waitingRef.current = null
    wasChangingRef.current = workspaceChanging
  }, [workspaceChanging])

  const pick = async (card: ZhishuExample) => {
    const text = t(card.prompt)
    waitingRef.current = null
    if (!card.needsFolder || !onWorkspaceChange) {
      requestComposerPrefill(topicId, text)
      return
    }
    setChoosingFolder(true)
    try {
      const current =
        session.workspace?.type === AGENT_WORKSPACE_TYPE.USER
          ? AbsoluteFilePathSchema.safeParse(session.workspace.path).data
          : undefined
      const path = await ipcApi.request('file.select_folder', { canCreateDirectory: true, defaultPath: current })
      if (!path) return
      const workspace = await ipcApi.request('ai.agent.workspace.register', { path })
      if (workspace.id === session.workspaceId) {
        requestComposerPrefill(topicId, text)
        return
      }
      waitingRef.current = { workspaceId: workspace.id, text }
      await onWorkspaceChange(workspace.id)
    } catch (error) {
      waitingRef.current = null
      logger.error('Choosing a folder for an example failed', error as Error)
      toast.error(t('agent.session.workspace_selector.create_failed'))
    } finally {
      setChoosingFolder(false)
    }
  }

  return (
    <ZhishuExampleCards
      cards={ZHISHU_AGENT_EXAMPLES}
      onPick={(card) => void pick(card)}
      disabled={choosingFolder || workspaceChanging}
    />
  )
}
