/**
 * Zhishu Workbench: the account's balance and image vouchers. Reads the site's replies
 * (`/api/apps/connect/balance`, `/api/apps/connect/topup/info`) into the IPC shapes, and holds the small rule the
 * voucher hint follows. Top-ups happen on the site's wallet page. No Electron or React here, so both sides and the tests share it.
 */

import type { ZhishuBalance, ZhishuTopUpInfo } from '@shared/ipc/schemas/zhishu'

export const EMPTY_ZHISHU_BALANCE: ZhishuBalance = {
  display: '',
  low: false,
  imageCredits: null,
  imageCreditsEnabled: false,
  imageCreditModels: null,
  teamMember: false
}

/** The daily low-balance notification; the notification center offers the site's wallet page for it. */
export const ZHISHU_LOW_BALANCE_NOTIFICATION_KIND = 'zhishu-low-balance'
/** The same notice for a team member, who can't top up (no top-up button). */
export const ZHISHU_LOW_BALANCE_TEAM_NOTIFICATION_KIND = 'zhishu-low-balance-team'

type Raw = Record<string, unknown>

function isRaw(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function modelNames(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((model): model is string => typeof model === 'string' && model !== '') : []
}

/** The site's balance reply; vouchers stay `null` on a site that does not report them. */
export function parseZhishuBalance(data: unknown): ZhishuBalance {
  if (!isRaw(data)) return EMPTY_ZHISHU_BALANCE
  const credits = data.image_credits
  return {
    display: text(data.display),
    low: data.low === true,
    imageCredits: typeof credits === 'number' && Number.isFinite(credits) ? Math.max(0, Math.floor(credits)) : null,
    imageCreditsEnabled: data.image_credits_enabled === true,
    imageCreditModels: Array.isArray(data.image_credit_models) ? modelNames(data.image_credit_models) : null,
    teamMember: data.team_member === true
  }
}

/** What the app needs of the site's top-up info; topping up itself happens on the site's wallet page. */
export function parseZhishuTopUpInfo(data: unknown): ZhishuTopUpInfo {
  return { imageCreditModels: isRaw(data) ? modelNames(data.image_credit_models) : [] }
}

/**
 * What the painting page says about vouchers for the next run, or null when vouchers don't apply (turned off or
 * unknown). A model the vouchers don't cover (banana, say) is only called out while the account holds vouchers and
 * the voucher model list is known, so nobody expects them to be spent.
 */
export function zhishuImageCreditHint(
  balance: Pick<ZhishuBalance, 'imageCredits' | 'imageCreditsEnabled'> | undefined,
  creditModels: readonly string[],
  model: string | undefined,
  images: number
): { kind: 'covered' | 'partial' | 'empty' | 'not_used'; count: number; left: number } | null {
  if (!balance?.imageCreditsEnabled || balance.imageCredits === null || !model) return null
  if (!creditModels.includes(model)) {
    const known = creditModels.length > 0
    return known && balance.imageCredits > 0
      ? { kind: 'not_used', count: Math.max(1, Math.floor(images) || 1), left: balance.imageCredits }
      : null
  }
  const count = Math.max(1, Math.floor(images) || 1)
  const left = balance.imageCredits
  if (left <= 0) return { kind: 'empty', count, left: 0 }
  if (left < count) return { kind: 'partial', count, left }
  return { kind: 'covered', count, left }
}
