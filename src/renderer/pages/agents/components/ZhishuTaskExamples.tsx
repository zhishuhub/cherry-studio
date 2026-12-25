import { FileText, Globe, Lightbulb, Newspaper } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'
import { loggerService } from '@logger'
import { requestComposerPrefill } from '@renderer/components/composer/variants/shared/useComposerPrefill'
import { ZhishuExampleCards } from '@renderer/components/ZhishuExampleCards'
import type { ZhishuExample } from '@renderer/components/zhishuExamples'
import { ipcApi } from '@renderer/ipc'
import { openRoute } from '@renderer/services/mainWindowNavigation'
import { toast } from '@renderer/services/toast'
import { buildAgentSessionTopicId } from '@shared/ai/agentSessionTopic'

const logger = loggerService.withContext('ZhishuTaskExamples')

const TASK_EXAMPLES: readonly ZhishuExample[] = [
  {
    id: 'briefing',
    icon: Newspaper,
    title: 'zhishu.examples.task.briefing.title',
    description: 'zhishu.examples.task.briefing.description',
    prompt: 'zhishu.examples.task.briefing.prompt'
  },
  {
    id: 'weekly_report',
    icon: FileText,
    title: 'zhishu.examples.task.weekly_report.title',
    description: 'zhishu.examples.task.weekly_report.description',
    prompt: 'zhishu.examples.task.weekly_report.prompt'
  },
  {
    id: 'topic',
    icon: Lightbulb,
    title: 'zhishu.examples.task.topic.title',
    description: 'zhishu.examples.task.topic.description',
    prompt: 'zhishu.examples.task.topic.prompt'
  },
  {
    id: 'watch_page',
    icon: Globe,
    title: 'zhishu.examples.task.watch_page.title',
    description: 'zhishu.examples.task.watch_page.description',
    prompt: 'zhishu.examples.task.watch_page.prompt'
  }
]

/**
 * Zhishu build: the scheduled task page before there is any task. A pick opens a new task of the built-in assistant
 * with the request typed in; it asks what it needs to know and only then adds the schedule, so nothing here spends
 * money by itself.
 */
export function ZhishuTaskExamples() {
  const { t } = useTranslation()
  const [opening, setOpening] = useState(false)

  const openTask = async (prompt?: string) => {
    if (opening) return
    setOpening(true)
    try {
      const { sessionId } = await ipcApi.request('ai.agent.assistant_session.create', {})
      if (prompt) {
        requestComposerPrefill(buildAgentSessionTopicId(sessionId), prompt)
        openRoute('/app/agents', { sessionId })
      } else {
        openRoute('/app/agents', { intent: 'task', sessionId })
      }
    } catch (error) {
      logger.error('Opening a task to set up a schedule failed', error as Error)
      toast.error(t('agent.session.create.error.failed'))
    } finally {
      setOpening(false)
    }
  }

  return (
    <div className="h-full min-h-0 overflow-y-auto">
      <div className="mx-auto flex min-h-full max-w-3xl flex-col items-center justify-center gap-4 px-6 py-8">
        <h2 className="text-center text-base font-medium text-foreground">{t('zhishu.examples.task.heading')}</h2>
        <ZhishuExampleCards
          cards={TASK_EXAMPLES}
          disabled={opening}
          onPick={(card) => void openTask(t(card.prompt))}
          footer={
            <div className="flex flex-col items-center gap-3">
              <Button variant="outline" disabled={opening} onClick={() => void openTask()}>
                {t('zhishu.examples.task.ask_agent')}
              </Button>
              <p>{t('zhishu.examples.task.cost_hint')}</p>
            </div>
          }
        />
      </div>
    </div>
  )
}
