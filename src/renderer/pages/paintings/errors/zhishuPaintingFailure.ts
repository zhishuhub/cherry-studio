import i18n from '@renderer/i18n/resolver'
import { toast } from '@renderer/services/toast'
import { isZhishuTeamMember } from '@renderer/services/zhishuAppPage'
import { knownZhishuOutOfBalance, zhishuTopUpAction } from '@renderer/services/zhishuOutOfBalance'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import { classifyErrorCategory, type ErrorCategory, extractProviderServerStatus } from '@shared/utils/errorCategory'
import { recognizeZhishuSiteError, ZHISHU_SPEND_LIMIT_ERROR_KEY } from '@shared/utils/zhishuSiteError'

export interface ZhishuPaintingFailure {
  /** Why there is no picture, in one sentence. */
  reasonKey: string
  /** The one button that helps; null when nothing here would. */
  action: 'again' | 'recharge' | 'raise_limit' | null
  /** The original reply, for when the sentence is not enough. */
  detail?: string
}

/**
 * The site finishes and charges for a picture even when the answer never arrives, so the user looks at the usage
 * records before paying for another one.
 */
const MAYBE_CHARGED = 'zhishu.paintings.failed_maybe_charged'
/** Main's own words for a run that ended without a usable picture (`ai.image.error.*`), in both languages. */
const MAYBE_CHARGED_MESSAGE = /可能已经扣费|may still have been billed/i

/** Main's image library, on a reference picture beyond even what `shrinkHugeReferences` takes. */
const REFERENCE_TOO_LARGE_MESSAGE = /exceeds pixel limit/i

/** `PaintingGenerateError`s raised in the app carry their code as the message. */
const LOCAL_FAILURES: Readonly<Record<string, Omit<ZhishuPaintingFailure, 'detail'>>> = {
  REQ_ERROR_NO_BALANCE: { reasonKey: 'zhishu.paintings.failed_quota', action: 'recharge' },
  INPUT_IMAGE_LIMIT_EXCEEDED: { reasonKey: 'paintings.input_image_limit_exceeded', action: 'again' },
  PROMPT_REQUIRED: { reasonKey: 'paintings.prompt_required', action: 'again' },
  GENERATE_FAILED: { reasonKey: 'zhishu.paintings.failed_empty', action: 'again' },
  // Offline, main cannot even ask the site for the image key (`ZhishuAccountService.getToolKey`).
  'Could not reach the site': { reasonKey: 'zhishu.paintings.failed_network', action: 'again' }
}

const REASONS: Readonly<Partial<Record<ErrorCategory, string>>> = {
  content: 'zhishu.paintings.failed_content',
  payload: 'zhishu.paintings.failed_payload',
  model: 'zhishu.paintings.failed_model',
  deprecated: 'zhishu.paintings.failed_model',
  rate_limit: 'zhishu.paintings.failed_busy',
  server: 'zhishu.paintings.failed_busy',
  network: MAYBE_CHARGED,
  stream: MAYBE_CHARGED,
  // Stopped at the proxy or its certificate, so the site never saw the request.
  proxy: 'zhishu.paintings.failed_network'
}

/**
 * Reads a failed run's stored message. Team members share a balance only their admin can top up. Main checks the
 * sign-in on every 401 and drops the image key it used, so an account still signed in only needs another try.
 */
export function describeZhishuPaintingFailure(
  message: string | null | undefined,
  teamMember: boolean,
  signedIn = true
): ZhishuPaintingFailure {
  const text = message?.trim() ?? ''
  // The app's own words for these two say no more than the sentence shown, so there are no details to offer.
  if (MAYBE_CHARGED_MESSAGE.test(text) || text === i18n.t('error.http.504')) {
    return { reasonKey: MAYBE_CHARGED, action: 'again' }
  }
  if (REFERENCE_TOO_LARGE_MESSAGE.test(text)) {
    return { reasonKey: 'zhishu.paintings.failed_payload', action: 'again', detail: text }
  }
  const local = LOCAL_FAILURES[text]
  const site = local ? null : recognizeZhishuSiteError(text)
  const category =
    site?.category ?? (extractProviderServerStatus(text) === 504 ? 'network' : classifyErrorCategory({ text }))
  const keyRefused = text === 'REQ_ERROR_TOKEN'
  const detail = local || keyRefused || !text ? undefined : text

  if (local?.action === 'recharge' || (!local && category === 'quota')) {
    return teamMember
      ? { reasonKey: 'zhishu.paintings.failed_quota_team', action: null, detail }
      : { reasonKey: 'zhishu.paintings.failed_quota', action: 'recharge', detail }
  }
  if (local) return local
  if (keyRefused || category === 'auth') {
    return signedIn
      ? { reasonKey: 'zhishu.paintings.failed_unknown', action: 'again', detail }
      : { reasonKey: 'zhishu.error.signed_out', action: null, detail }
  }
  // The account itself is refused (disabled, spending limit used up): the site's own words, and no retry.
  if (category === 'permission' && site) {
    const limit = site.i18nKey === ZHISHU_SPEND_LIMIT_ERROR_KEY
    return { reasonKey: site.i18nKey, action: limit ? 'raise_limit' : null, detail }
  }
  return { reasonKey: REASONS[category] ?? 'zhishu.paintings.failed_unknown', action: 'again', detail }
}

let paintingOnScreen: string | null = null

/** The painting page says which painting the user is looking at, or null when it is out of sight. */
export function setZhishuPaintingOnScreen(paintingId: string | null): void {
  paintingOnScreen = paintingId
}

/**
 * Zhishu build: a painting on screen shows its failure where the picture would be, so only one that failed out of sight
 * is announced. Returns false in the upstream build, which has its own dialog.
 */
export function presentZhishuPaintingFailure(paintingId: string, error: unknown): boolean {
  if (!isZhishuManaged()) return false
  if (paintingId === paintingOnScreen) return true
  const failure = describeZhishuPaintingFailure(
    error instanceof Error ? error.message : String(error),
    isZhishuTeamMember()
  )
  const quota = failure.action === 'recharge' ? knownZhishuOutOfBalance() : undefined
  toast.error({
    title: i18n.t('zhishu.paintings.failed_out_of_sight'),
    // With a gift to claim the button is not about paying, and neither is the line above it.
    description: quota?.claimsGift ? i18n.t(quota.textKey, { amount: quota.amount }) : i18n.t(failure.reasonKey),
    timeout: 8000,
    ...(failure.action === 'recharge' && { action: zhishuTopUpAction(toast) })
  })
  return true
}
