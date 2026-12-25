import { ChevronRight, Copy, Send } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ScrollArea
} from '@cherrystudio/ui'
import { cn } from '@cherrystudio/ui/lib/utils'
import { loggerService } from '@logger'
import { ipcApi } from '@renderer/ipc'
import { createPopup, type PopupInjectedProps } from '@renderer/services/popup'
import { toast } from '@renderer/services/toast'
import type { SerializedError } from '@renderer/types/error'
import { classifyError } from '@renderer/utils/errorClassifier'

import { buildZhishuErrorReport } from './zhishuErrorReport'

const logger = loggerService.withContext('ZhishuErrorDetail')
/** The site lists reports by this line; the whole text goes along as the details. */
const MAX_REPORT_TITLE = 500

interface ZhishuErrorDetailParams {
  error?: SerializedError
  /** What the error card says: the cause and what to do about it. */
  heading?: string
  modelId?: string
  /** The raw error, for whoever helps the user. */
  details: ReactNode
}

type SendState = 'idle' | 'sending' | 'sent' | 'failed'

/**
 * Zhishu build: what opens from an error card. The cause, one click to tell us, and the raw error folded away; no
 * checks to read and nothing that asks another model at the user's cost.
 */
function ZhishuErrorDetailDialog({
  open,
  resolve,
  error,
  heading,
  modelId,
  details
}: ZhishuErrorDetailParams & PopupInjectedProps<void>) {
  const { t } = useTranslation()
  const [showDetails, setShowDetails] = useState(false)
  const [sendState, setSendState] = useState<SendState>('idle')
  const cause = heading || t(classifyError(error).i18nKey)
  const report = buildZhishuErrorReport({
    heading: cause,
    error,
    modelId,
    labels: { model: t('zhishu.error_detail.model'), status: t('zhishu.error_detail.status') }
  })

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(report)
      toast.success(t('message.copied'))
    } catch (failure) {
      logger.warn('Copying the error report failed', failure as Error)
      toast.error(t('common.copy_failed'))
    }
  }

  const send = async () => {
    setSendState('sending')
    try {
      const accepted = await ipcApi.request('zhishu.send_user_report', {
        message: cause.slice(0, MAX_REPORT_TITLE),
        detail: report
      })
      setSendState(accepted ? 'sent' : 'failed')
    } catch (failure) {
      logger.warn('Sending the error report failed', failure as Error)
      setSendState('failed')
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) resolve()
      }}>
      <DialogContent size="lg" closeLabel={t('common.close')}>
        <DialogHeader>
          <DialogTitle>{t('zhishu.error_detail.title')}</DialogTitle>
          <DialogDescription className="text-foreground">{cause}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <div className="text-xs text-muted-foreground">{t('zhishu.error_detail.report_hint')}</div>
          <ScrollArea className="max-h-40 rounded-md border border-border bg-background-subtle">
            <div className="selectable p-2.5 text-xs leading-5 whitespace-pre-wrap [overflow-wrap:anywhere]">
              {report}
            </div>
          </ScrollArea>
          {(sendState === 'sent' || sendState === 'failed') && (
            <div role="status" className={cn('text-xs', sendState === 'sent' ? 'text-success' : 'text-warning')}>
              {t(sendState === 'sent' ? 'zhishu.error_detail.sent' : 'zhishu.error_detail.send_failed')}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="self-start text-muted-foreground"
            aria-expanded={showDetails}
            onClick={() => setShowDetails((shown) => !shown)}>
            <ChevronRight size={14} className={cn('transition-transform', showDetails && 'rotate-90')} />
            {t('zhishu.error_detail.technical')}
          </Button>
          {showDetails && <ScrollArea className="max-h-[35vh]">{details}</ScrollArea>}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => void copy()}>
            <Copy size={14} />
            {t('zhishu.error_detail.copy')}
          </Button>
          <Button
            type="button"
            variant="emphasis"
            loading={sendState === 'sending'}
            disabled={sendState === 'sent'}
            onClick={() => void send()}>
            {sendState !== 'sending' && <Send size={14} />}
            {t('zhishu.error_detail.send')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const ZhishuErrorDetailPopup = createPopup<ZhishuErrorDetailParams, void>(ZhishuErrorDetailDialog)

export function showZhishuErrorDetail(params: ZhishuErrorDetailParams): void {
  void ZhishuErrorDetailPopup.show(params)
}
