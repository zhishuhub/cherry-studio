/**
 * Zhishu Workbench: the account's balance, image vouchers and in-app top-ups. Reads the site's replies
 * (`/api/apps/connect/balance`, `/api/apps/connect/topup/*`) into the IPC shapes, and holds the small rules the
 * recharge dialog and the voucher hint follow. No Electron or React here, so both sides and the tests share it.
 */

import type {
  ZhishuBalance,
  ZhishuPayMethod,
  ZhishuTopUpInfo,
  ZhishuTopUpOrder,
  ZhishuTopUpOrderStatus,
  ZhishuTopUpPackage
} from '@shared/ipc/schemas/zhishu'

export const EMPTY_ZHISHU_BALANCE: ZhishuBalance = {
  display: '',
  low: false,
  imageCredits: null,
  imageCreditsEnabled: false,
  imageCreditModels: null,
  teamMember: false
}

/** The daily low-balance notification; the notification center offers the in-app top-up for it. */
export const ZHISHU_LOW_BALANCE_NOTIFICATION_KIND = 'zhishu-low-balance'
/** The same notice for a team member, who can't top up (no top-up button). */
export const ZHISHU_LOW_BALANCE_TEAM_NOTIFICATION_KIND = 'zhishu-low-balance-team'

/** Packages under this many yuan stay on the website (the app offers the ones people actually buy). */
export const ZHISHU_RECHARGE_MIN_PAY = 100

/** Package names the site shows, by package id; other ids go without a name. */
export const ZHISHU_RECHARGE_TIER_KEYS: Record<string, string> = {
  value: 'zhishu.recharge.tier.value',
  pro: 'zhishu.recharge.tier.pro',
  ultra: 'zhishu.recharge.tier.ultra',
  max: 'zhishu.recharge.tier.max'
}

const ORDER_STATUSES = ['pending', 'success', 'failed', 'expired', 'voided'] as const

type Raw = Record<string, unknown>

function isRaw(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function finiteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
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

function parsePackages(value: unknown): ZhishuTopUpPackage[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry) => {
    if (!isRaw(entry)) return []
    const id = text(entry.id)
    if (!id) return []
    return [
      {
        id,
        payAmount: finiteNumber(entry.pay_amount),
        creditAmount: finiteNumber(entry.credit_amount),
        imageCredits: Math.max(0, Math.floor(finiteNumber(entry.image_credits))),
        custom: entry.custom === true
      }
    ]
  })
}

/** The site's top-up info (the same reply its wallet page reads). */
export function parseZhishuTopUpInfo(data: unknown): ZhishuTopUpInfo {
  const raw = isRaw(data) ? data : {}
  return {
    wechat: { enabled: raw.enable_wechat_pay_topup === true, packages: parsePackages(raw.wechat_pay_packages) },
    alipay: { enabled: raw.enable_alipay_topup === true, packages: parsePackages(raw.alipay_packages) },
    imageCreditModels: modelNames(raw.image_credit_models)
  }
}

/** A placed order; null when the reply has no code to scan or no order number. */
export function parseZhishuTopUpOrder(data: unknown): ZhishuTopUpOrder | null {
  if (!isRaw(data)) return null
  const qrCode = text(data.qr_code)
  const tradeNo = text(data.trade_no)
  if (!qrCode || !tradeNo) return null
  const topUpPackage = isRaw(data.package) ? data.package : {}
  return {
    tradeNo,
    qrCode,
    payUrl: text(data.pay_url),
    expiresIn: typeof data.expires_in === 'number' && Number.isFinite(data.expires_in) ? data.expires_in : -1,
    expiresAt: finiteNumber(data.expires_at),
    payAmount: finiteNumber(topUpPackage.pay_amount),
    creditAmount: finiteNumber(topUpPackage.credit_amount),
    imageCredits: Math.max(0, Math.floor(finiteNumber(topUpPackage.image_credits)))
  }
}

export function parseZhishuTopUpOrderStatus(data: unknown): ZhishuTopUpOrderStatus {
  const raw = isRaw(data) ? data : {}
  const status = ORDER_STATUSES.find((value) => value === raw.status) ?? 'pending'
  return { status, creditAmount: finiteNumber(raw.credit_amount) }
}

/** The packages the app offers for a payment method: the site's fixed ones from ¥100 up, cheapest first. */
export function zhishuRechargePackages(info: ZhishuTopUpInfo, method: ZhishuPayMethod): ZhishuTopUpPackage[] {
  return info[method].packages
    .filter((entry) => !entry.custom && entry.payAmount >= ZHISHU_RECHARGE_MIN_PAY && entry.creditAmount > 0)
    .sort((a, b) => a.payAmount - b.payAmount)
}

/** Payment methods the site has on, WeChat first (what the website shows first). */
export function zhishuPayMethods(info: ZhishuTopUpInfo): ZhishuPayMethod[] {
  return (['wechat', 'alipay'] as const).filter(
    (method) => info[method].enabled && zhishuRechargePackages(info, method).length > 0
  )
}

/** A US-dollar credit the way the site writes it: "$1,200", cents only when there are any. */
export function formatZhishuCredit(amount: number): string {
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2
  }).format(amount)
  return `$${formatted}`
}

/** A yuan amount without the sign: "258", or "258.5". */
export function formatZhishuYuan(amount: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(amount)
}

/** How long to wait before asking the site about an order again (the website's own schedule). */
export function zhishuPaymentPollDelay(elapsedMs: number): number {
  if (elapsedMs < 2 * 60_000) return 2_000
  if (elapsedMs < 10 * 60_000) return 10_000
  return 30_000
}

/**
 * When the code stops working, on this computer's clock (ms). Counted from when the reply arrived, so a wrong
 * system clock does not matter; falls back to the site's absolute time, and 0 when the site said neither.
 */
export function zhishuPaymentDeadline(order: Pick<ZhishuTopUpOrder, 'expiresIn' | 'expiresAt'>, receivedAt: number) {
  if (order.expiresIn >= 0) return receivedAt + order.expiresIn * 1000
  if (order.expiresAt > 0) return order.expiresAt * 1000
  return 0
}

/** Within this long of expiring the dialog says how many minutes are left. */
export const ZHISHU_PAYMENT_EXPIRY_NOTICE_MS = 3 * 60_000

/** Whole minutes left before the code expires, rounded up; null when there is no deadline or it is far off. */
export function zhishuPaymentMinutesLeft(deadline: number, now: number): number | null {
  if (deadline <= 0) return null
  const left = deadline - now
  if (left <= 0 || left > ZHISHU_PAYMENT_EXPIRY_NOTICE_MS) return null
  return Math.ceil(left / 60_000)
}

/** The order can no longer be paid. */
export function isZhishuPaymentClosed(status: ZhishuTopUpOrderStatus['status']): boolean {
  return status === 'failed' || status === 'expired' || status === 'voided'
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
