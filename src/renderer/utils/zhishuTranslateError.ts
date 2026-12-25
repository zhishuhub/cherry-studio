import type { SerializedError } from '@renderer/types/error'
import { classifyError } from '@renderer/utils/errorClassifier'
import { serializeToastError } from '@renderer/utils/errorToast'
import { isZhishuManaged, ZHISHU_PROVIDER_ID } from '@shared/data/presets/zhishu'

/** What the site answered: with it a failure is told apart (out of balance, signed out, busy) as it is in chat. */
const SITE_ANSWER_FIELDS = [
  'statusCode',
  'responseBody',
  'providerErrorCode',
  'providerErrorCategory',
  'providerErrorCodeCategory'
] as const

/** A failed translation keeps only its text upstream; the Zhishu build keeps the site's answer with it. */
export function keepSiteAnswer(error: Error, source: SerializedError | undefined): void {
  if (!isZhishuManaged() || !source) return
  for (const field of SITE_ANSWER_FIELDS) {
    if (source[field] != null) Object.assign(error, { [field]: source[field] })
  }
}

/** The failure is one the app explains in its own words; local hints ("result is empty") are shown as they are. */
export function isExplainedTranslateError(error: unknown): boolean {
  return isZhishuManaged() && classifyError(serializeToastError(error), ZHISHU_PROVIDER_ID).category !== 'unknown'
}
