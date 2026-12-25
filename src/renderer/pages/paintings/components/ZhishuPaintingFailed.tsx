import { ImageOff } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, EmptyState } from '@cherrystudio/ui'
import { ZhishuTopUpButton } from '@renderer/components/ZhishuTopUpButton'
import { useZhishuBalance } from '@renderer/hooks/useZhishuBalance'
import { useZhishuSetupGift } from '@renderer/hooks/useZhishuSetupGift'
import { openZhishuKeysPage } from '@renderer/services/zhishuAppPage'
import { zhishuOutOfBalance } from '@renderer/services/zhishuOutOfBalance'

import { describeZhishuPaintingFailure } from '../errors/zhishuPaintingFailure'
import type { PaintingData } from '../model/types/paintingData'

interface ZhishuPaintingFailedProps {
  painting: Pick<PaintingData, 'generationStatus' | 'generationError'>
  /** Another run is under way, here or for another painting. */
  busy: boolean
  onAgain: () => void
}

/**
 * Zhishu build: in the picture's place when a saved painting has none. Says why the run failed and offers the one thing
 * that helps. The reason lives in memory only, so after a restart it can just say there is no picture.
 */
export default function ZhishuPaintingFailed({ painting, busy, onAgain }: ZhishuPaintingFailedProps) {
  const { t } = useTranslation()
  const { loggedIn, balance } = useZhishuBalance()
  const [showDetail, setShowDetail] = useState(false)
  const { generationStatus, generationError } = painting
  const failure =
    generationStatus === 'failed'
      ? describeZhishuPaintingFailure(generationError, balance.data?.teamMember === true, loggedIn)
      : undefined
  const action = failure ? failure.action : 'again'
  // The button below then claims the gift, so the line above it must not ask for money.
  const { gift } = useZhishuSetupGift(action === 'recharge')
  const quota = action === 'recharge' ? zhishuOutOfBalance(gift) : undefined

  if (generationStatus !== 'failed' && generationStatus !== 'canceled') {
    return <EmptyState compact icon={ImageOff} title={t('zhishu.paintings.no_image')} />
  }

  return (
    <div role="status" className="flex max-w-md flex-col items-center px-4 text-center">
      <ImageOff className="size-8 text-muted-foreground" strokeWidth={1.5} aria-hidden />
      <p className="mt-3 text-sm font-medium text-foreground">
        {t(failure ? 'zhishu.paintings.failed' : 'zhishu.paintings.canceled')}
      </p>
      {failure && (
        <p className="mt-1 text-muted-foreground text-xs leading-5">
          {quota?.claimsGift ? t(quota.textKey, { amount: quota.amount }) : t(failure.reasonKey)}
        </p>
      )}
      <div className="mt-3 flex items-center gap-2 empty:hidden">
        {action === 'recharge' && <ZhishuTopUpButton />}
        {action === 'raise_limit' && (
          <Button type="button" size="sm" onClick={() => void openZhishuKeysPage()}>
            {t('zhishu.account.raise_limit')}
          </Button>
        )}
        {(action === 'again' || (action === 'recharge' && !!balance.data?.display && !balance.data.low)) && (
          <Button type="button" size="sm" disabled={busy} onClick={onAgain}>
            {t('zhishu.paintings.again_once')}
          </Button>
        )}
        {failure?.detail && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-expanded={showDetail}
            onClick={() => setShowDetail((shown) => !shown)}>
            {t('error.diagnosis.view_details')}
          </Button>
        )}
      </div>
      {showDetail && failure?.detail && (
        <p className="mt-2 max-h-32 w-full overflow-y-auto rounded-md bg-muted px-3 py-2 text-left text-muted-foreground text-xs leading-5 break-words whitespace-pre-wrap select-text">
          {failure.detail}
        </p>
      )}
    </div>
  )
}
