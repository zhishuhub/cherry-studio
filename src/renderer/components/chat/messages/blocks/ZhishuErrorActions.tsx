import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'
import { loggerService } from '@logger'
import { requestComposerPrefill } from '@renderer/components/composer/variants/shared/useComposerPrefill'
import { useCommandRuntime } from '@renderer/hooks/command'
import { useZhishuBalance } from '@renderer/hooks/useZhishuBalance'
import { ipcApi } from '@renderer/ipc'
import { openZhishuKeysPage } from '@renderer/services/zhishuAppPage'
import { openZhishuDiskCleanup } from '@renderer/services/zhishuDiskCleanup'
import { formatErrorMessageWithPrefix } from '@renderer/utils/error'
import type { ErrorClassification } from '@renderer/utils/errorClassifier'
import { resolveUniqueModelId } from '@renderer/utils/message/modelIdentity'
import { buildAgentSessionTopicId, extractAgentSessionId, isAgentSessionTopic } from '@shared/ai/agentSessionTopic'

import { useMessageListActions, useMessageListMessages, useOptionalMessageListGenerating } from '../MessageListProvider'
import type { MessageListActions, MessageListItem } from '../types'
import { hasReplyBeside, isLatestReply, type ZhishuErrorAction, zhishuErrorActions } from './zhishuErrorRecovery'

const logger = loggerService.withContext('ZhishuErrorActions')

const LABEL_KEYS: Record<ZhishuErrorAction, string> = {
  retry: 'zhishu.error_action.retry',
  resume: 'zhishu.error_action.resume',
  finish: 'zhishu.error_action.finish',
  compact: 'zhishu.error_action.compact',
  switch_model: 'zhishu.error_action.switch_model',
  raise_limit: 'zhishu.account.raise_limit',
  free_disk_space: 'zhishu.error_action.free_disk_space'
}

/** How long the buttons stay off after a send was accepted, until the new reply takes the card's place. */
const SENT_PAUSE_MS = 3000

interface Props {
  message: MessageListItem
  classification: ErrorClassification
  /** The app's own key for the failure (`error.i18nKey`), when it has one. */
  appErrorKey?: string
  /** The card already shows a button of its own (top up, settings). */
  hasOwnButton: boolean
}

/**
 * Zhishu build: what the user can do about a failed reply, right on its error card. Only the user starts a new try,
 * because it can cost money again.
 */
export function ZhishuErrorActions(props: Props) {
  const messages = useMessageListMessages()
  const { sendMessage } = useMessageListActions()
  // Exports, previews and read-only conversations can't send; an older failure was left behind by what came after it.
  if (!sendMessage || !isLatestReply(messages, props.message)) return null
  const buttons = (
    <RecoveryButtons {...props} sendMessage={sendMessage} besideOthers={hasReplyBeside(messages, props.message)} />
  )
  return props.classification.category === 'quota' ? <AfterTopUp>{buttons}</AfterTopUp> : buttons
}

/** With an empty balance every new try fails the same way, so it waits until the site reports money again. */
function AfterTopUp({ children }: { children: ReactNode }) {
  const { balance } = useZhishuBalance()
  return balance.data?.display && !balance.data.low ? children : null
}

function RecoveryButtons({
  message,
  classification,
  appErrorKey,
  hasOwnButton,
  sendMessage,
  besideOthers
}: Props & { sendMessage: NonNullable<MessageListActions['sendMessage']>; besideOthers: boolean }) {
  const { t } = useTranslation()
  const { notifyError, notifyInfo, notifyWarning, regenerateMessage, regenerateMessageUsingModel } =
    useMessageListActions()
  const commands = useCommandRuntime()
  const generating = useOptionalMessageListGenerating()
  const [canPickModel, setCanPickModel] = useState(false)
  const [pickedModel, setPickedModel] = useState(false)
  const [running, setRunning] = useState(false)
  const [sent, setSent] = useState(false)
  const [compacted, setCompacted] = useState(false)
  const runningRef = useRef(false)
  const isAgent = isAgentSessionTopic(message.topicId)

  // The composer registers its model picker without telling anyone, so this looks again after every render.
  useEffect(() => {
    setCanPickModel(commands.hasHandler('chat.model.select'))
  })

  useEffect(() => {
    if (!sent) return
    const timer = setTimeout(() => setSent(false), SENT_PAUSE_MS)
    return () => clearTimeout(timer)
  }, [sent])

  const actions = zhishuErrorActions({
    category: classification.category,
    headingKey: classification.i18nKey,
    appErrorKey,
    isAgent,
    pickedModel,
    hasOwnButton
  }).filter((action) => {
    // Beside other models' answers only the failed one answers again, always with its own model.
    if (action === 'switch_model') return canPickModel && !besideOthers
    if (action === 'retry') return !!regenerateMessage
    return true
  })
  if (actions.length === 0) return null

  const answerAgain = async () => {
    const ownModelId = resolveUniqueModelId(message.modelId, message.model ?? message.messageSnapshot?.model)
    if (besideOthers && ownModelId && regenerateMessageUsingModel) {
      await regenerateMessageUsingModel(message.id, ownModelId)
    } else {
      await regenerateMessage?.(message.id)
    }
    return true
  }

  const compactThenResume = async () => {
    const sessionId = extractAgentSessionId(message.topicId)
    // Most agents answer only once the compaction is over, which can take a minute.
    notifyInfo?.(t('zhishu.error_action.compacting'))
    const result = await ipcApi.request('ai.agent.session.run_slash_command', { sessionId, text: '/compact' })
    const accepted = result.submitAsMessage ? await sendMessage('/compact') : result.accepted
    if (!accepted) {
      notifyWarning?.(result.notice?.title ?? t('zhishu.error_action.compact_failed'))
      return false
    }
    // Going on costs money again, so the user sends it.
    setCompacted(true)
    requestComposerPrefill(buildAgentSessionTopicId(sessionId), t('zhishu.error_action.resume_text'))
    return true
  }

  // Resolves to whether something was sent; the conversation itself says why it was not.
  const send: Partial<Record<ZhishuErrorAction, () => Promise<boolean>>> = {
    retry: answerAgain,
    resume: () => sendMessage(t('zhishu.error_action.resume_text')),
    finish: () => sendMessage(t('zhishu.error_action.finish_text')),
    compact: compactThenResume
  }

  const run = async (action: ZhishuErrorAction) => {
    if (action === 'switch_model') {
      setPickedModel(true)
      commands.execute('chat.model.select')
      return
    }
    if (action === 'raise_limit') {
      await openZhishuKeysPage()
      return
    }
    if (action === 'free_disk_space') {
      openZhishuDiskCleanup()
      return
    }
    // A second click can land before the button is drawn as disabled, and each try can cost money.
    if (runningRef.current) return
    runningRef.current = true
    setRunning(true)
    try {
      setSent((await send[action]?.()) === true)
    } catch (error) {
      logger.warn('Going on after a failed reply did not work', error as Error, { messageId: message.id, action })
      notifyError?.(formatErrorMessageWithPrefix(error, t('zhishu.error_action.failed')))
    } finally {
      runningRef.current = false
      setRunning(false)
    }
  }

  return (
    // The card itself opens the error details, and a disabled button lets the click through to what is under it.
    <div
      className="flex cursor-default flex-wrap items-center gap-2"
      onClick={(event: MouseEvent) => event.stopPropagation()}>
      {actions.map((action) => (
        <Button
          key={action}
          size="sm"
          type="button"
          variant="outline"
          className="rounded-[5px] hover:border-border-strong"
          disabled={action in send && (generating || running || sent || (action === 'compact' && compacted))}
          onClick={() => void run(action)}>
          {t(LABEL_KEYS[action])}
        </Button>
      ))}
    </div>
  )
}
