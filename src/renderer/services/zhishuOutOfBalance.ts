import { mutate } from 'swr'

import { loggerService } from '@logger'
import i18n from '@renderer/i18n/resolver'
import { ipcApi } from '@renderer/ipc'
import { IpcError } from '@shared/ipc/errors/IpcError'
import { zhishuErrorCodes } from '@shared/ipc/errors/zhishu'
import type { ZhishuSetupGift } from '@shared/ipc/schemas/zhishu'

import { isZhishuTeamMember, openZhishuRecharge } from './zhishuAppPage'

const logger = loggerService.withContext('ZhishuOutOfBalance')

/** What an account out of balance is told, and the one button that gets it going again. */
export interface ZhishuOutOfBalance {
  textKey: string
  /** Missing for a team member: only the team's admin can top up. */
  labelKey?: string
  /** The button claims the new user gift; otherwise it opens the top-up page. */
  claimsGift?: boolean
  /** The gift's amount for both texts, as the site formats it. */
  amount?: string
}

/** Zhishu build: nobody is asked to pay while a gift that would do is still waiting to be claimed. */
export function zhishuOutOfBalance(gift: ZhishuSetupGift | null | undefined): ZhishuOutOfBalance {
  if (isZhishuTeamMember()) return { textKey: 'zhishu.error.quota_team' }
  if (gift?.status === 'available') {
    return {
      textKey: 'zhishu.error.quota_gift',
      labelKey: 'zhishu.gift.chip',
      claimsGift: true,
      amount: gift.amountDisplay
    }
  }
  return { textKey: 'error.diagnosis.quota', labelKey: 'zhishu.account.recharge' }
}

/** Where the outcome of a claim is told; callers pass `toast`, which itself uses this module. */
interface ClaimFeedback {
  success: (title: string) => unknown
  error: (title: string) => unknown
}

let knownGift: ZhishuSetupGift | null = null

/** Called by ZhishuBalanceWatcher whenever the gift is read; `null` forgets it (signed out, or not read yet). */
export function rememberZhishuSetupGift(gift: ZhishuSetupGift | null): void {
  knownGift = gift
}

/** `zhishuOutOfBalance` for error toasts, which are shown from outside React and go by the gift as last read. */
export function knownZhishuOutOfBalance(): ZhishuOutOfBalance {
  return zhishuOutOfBalance(knownGift)
}

/** The button of such a toast; undefined for a team member. */
export function zhishuTopUpAction(feedback: ClaimFeedback) {
  const { labelKey, claimsGift, amount } = knownZhishuOutOfBalance()
  if (!labelKey) return undefined
  return {
    label: i18n.t(labelKey, { amount }),
    onClick: () => (claimsGift ? claimZhishuSetupGift(feedback) : openZhishuRecharge())
  }
}

/**
 * Claims the new user gift and refreshes every place that shows it or the balance.
 * @param announce false where the page itself turns to "received", so the same is not said twice.
 */
export async function claimZhishuSetupGift(feedback: ClaimFeedback, { announce = true } = {}): Promise<void> {
  try {
    const next = await ipcApi.request('zhishu.claim_setup_gift')
    if (announce) feedback.success(i18n.t('zhishu.gift.claimed', { amount: next.amountDisplay }))
    await mutate('zhishu/setup-gift', next, { revalidate: false })
    void mutate('zhishu/balance')
  } catch (error) {
    logger.warn('Claiming the Zhishu setup gift failed', error as Error)
    // Only the site's own refusal is worded for the user.
    const refusal = error instanceof IpcError && error.code === zhishuErrorCodes.REJECTED ? error.message : ''
    feedback.error(refusal || i18n.t('zhishu.error.network'))
    void mutate('zhishu/setup-gift')
  }
}
