import type { SerializedError } from '@renderer/types/error'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import { extractHttpStatus } from '@shared/utils/errorCategory'
import { recognizeZhishuSiteError, type ZhishuSiteError } from '@shared/utils/zhishuSiteError'

export const ZHISHU_DISK_FULL_ERROR_KEY = 'zhishu.error.disk_full'

// Linux also reports ENOSPC for running out of file watchers, which freeing space does not solve.
const DISK_FULL =
  /\bENOSPC\b(?!: System limit)|no space left on device|database or disk is full|not enough space on the disk/i

/**
 * Zhishu build: errors that get their own words instead of the general ones — the site's refusals and a full disk.
 * Null for anything else, and always null in the upstream build.
 */
export function recognizeZhishuError(error: SerializedError, status?: number): ZhishuSiteError | null {
  if (!isZhishuManaged()) return null
  const text = [error.message, asText(error.responseBody), asText(error.data)].filter(Boolean).join('\n')
  // An error that came over HTTP is about a disk on the other side, which the user can't clear.
  if ((status ?? extractHttpStatus(text)) === undefined && DISK_FULL.test(text)) {
    return { category: 'unknown', i18nKey: ZHISHU_DISK_FULL_ERROR_KEY }
  }
  return recognizeZhishuSiteError(text, status)
}

function asText(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return ''
  try {
    return JSON.stringify(value)
  } catch {
    return ''
  }
}
