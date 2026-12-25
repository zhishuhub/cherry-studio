import { Ticket } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'

import { cn } from '@cherrystudio/ui/lib/utils'
import { useZhishuBalance } from '@renderer/hooks/useZhishuBalance'
import { ipcApi } from '@renderer/ipc'
import { zhishuImageCreditHint } from '@shared/data/presets/zhishuTopUp'

type ZhishuImageCreditHintProps = {
  model: string | undefined
  /** Pictures the next run asks for. */
  images: number
  generating: boolean
  /** Next to 「照原样再画」 under a finished picture: what drawing it once more costs, with or without vouchers. */
  again?: boolean
}

/**
 * Zhishu build: next to the painting controls, what the next run takes from the image vouchers (the site pays a whole
 * run of a voucher model with vouchers when there are enough, otherwise the whole run from the balance and the
 * vouchers stay), or that the chosen model is paid from the balance while the account holds vouchers. Silent when
 * vouchers are off, except under a finished picture, where drawing it again always names its price.
 */
export default function ZhishuImageCreditHint({ model, images, generating, again }: ZhishuImageCreditHintProps) {
  const { t } = useTranslation()
  const { loggedIn, balance, refresh } = useZhishuBalance()
  // Which models use vouchers comes with the balance (team members included); an older site leaves it out, and
  // then the top-up info has it (which team members can't read).
  const balanceModels = balance.data?.imageCreditModels
  const info = useSWR(
    loggedIn && balance.data && balanceModels === null ? 'zhishu/topup-info' : null,
    () => ipcApi.request('zhishu.get_topup_info'),
    { revalidateOnFocus: false, shouldRetryOnError: false }
  )

  // A finished run used vouchers: read the count again.
  const wasGenerating = useRef(generating)
  useEffect(() => {
    if (wasGenerating.current && !generating) refresh()
    wasGenerating.current = generating
  }, [generating, refresh])

  const models = balanceModels ?? info.data?.imageCreditModels
  const hint = zhishuImageCreditHint(balance.data, models ?? [], model, images)
  if (again && hint?.kind !== 'covered') {
    // Not read yet, or vouchers that may or may not pay for this model: no price rather than a wrong one.
    if (!balance.data || (!models && balance.data.imageCreditsEnabled && balance.data.imageCredits)) return null
    return (
      <span role="status" className="px-1 text-muted-foreground text-xs">
        {t('zhishu.paintings.credits_again_balance')}
      </span>
    )
  }
  if (!hint) return null
  const single = hint.count === 1
  let text: string
  if (again) {
    text = single
      ? t('zhishu.paintings.credits_again_one', { left: hint.left })
      : t('zhishu.paintings.credits_again_many', { number: hint.count, left: hint.left })
  } else if (hint.kind === 'not_used') {
    text = t('zhishu.paintings.credits_not_used')
  } else if (hint.kind === 'empty') {
    text = t(single ? 'zhishu.paintings.credits_empty_one' : 'zhishu.paintings.credits_empty_many')
  } else if (hint.kind === 'partial') {
    text = t('zhishu.paintings.credits_partial', { left: hint.left })
  } else {
    text = single
      ? t('zhishu.paintings.credits_covered_one', { left: hint.left })
      : t('zhishu.paintings.credits_covered_many', { number: hint.count, left: hint.left })
  }

  return (
    <span
      role="status"
      title={text}
      className={cn(
        'inline-flex min-w-0 shrink items-center gap-1 px-1 text-muted-foreground text-xs',
        !again && 'truncate'
      )}>
      <Ticket className="size-3.5 shrink-0" strokeWidth={1.5} aria-hidden />
      <span className={again ? undefined : 'truncate'}>{text}</span>
    </span>
  )
}
