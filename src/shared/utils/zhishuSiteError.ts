/**
 * Zhishu Workbench: the site's refusals that need their own words. They come as 401 or 403, which the general rules
 * read as an expired sign-in or a model problem, and neither helps when the account is disabled or its spending limit
 * is used up. No Electron or React here, so both sides and the tests share it.
 */

import { isZhishuManaged } from '@shared/data/presets/zhishu'

import { type ErrorCategory, extractHttpStatus } from './errorCategory'

export interface ZhishuSiteError {
  category: ErrorCategory
  /** The copy to show: this error's own words, or the category's usual ones. */
  i18nKey: string
}

/**
 * The spending limit of the account's workbench key (one for all its computers) is used up. Topping up or another model
 * does not help, so the one useful button opens the site's page to raise it (`openZhishuKeysPage`).
 */
export const ZHISHU_SPEND_LIMIT_ERROR_KEY = 'zhishu.error.spend_limit'

/** What the main process puts in place of the site's bare "invalid key" reply once it knows the limit is used up. */
export const ZHISHU_SPEND_LIMIT_MESSAGE = '智枢工作台的花费上限用完了，请到网站调高'

/** A model turned the request away although the site still takes the account's key, so signing in again won't help. */
export const ZHISHU_MODEL_BUSY_ERROR_KEY = 'zhishu.error.model_busy'

/** What the main process puts in place of such a model's 401 once the site has confirmed the key. */
export const ZHISHU_MODEL_BUSY_MESSAGE = '这个模型现在有点忙，换个模型试试'

// In the site's own words, most specific first. `permission` rather than `quota` for the account's own problems:
// a quota error offers to top up, which would take money without solving any of them.
const SITE_ERRORS: readonly { pattern: RegExp; category: ErrorCategory; i18nKey?: string }[] = [
  // First, because the model's own refusal is quoted behind it and can read like any of the rest.
  { pattern: new RegExp(ZHISHU_MODEL_BUSY_MESSAGE), category: 'server', i18nKey: ZHISHU_MODEL_BUSY_ERROR_KEY },
  { pattern: /主账号已停用/, category: 'permission', i18nKey: 'zhishu.error.owner_disabled' },
  {
    pattern: /用户已被封禁|该用户已被禁用|User has been banned|This user has been disabled/i,
    category: 'permission',
    i18nKey: 'zhishu.error.account_disabled'
  },
  { pattern: /IP 不在令牌允许访问的列表中/, category: 'permission', i18nKey: 'zhishu.error.ip_blocked' },
  {
    pattern: /花费上限用完|token quota is not enough/i,
    category: 'permission',
    i18nKey: ZHISHU_SPEND_LIMIT_ERROR_KEY
  },
  { pattern: /额度不足/, category: 'quota' },
  { pattern: /内容审计|命中风险/, category: 'content' }
]

/**
 * The site refusal behind an error, or null for anything else (always null in the upstream build).
 * @param text The error's message and, when there is one, its reply body.
 * @param status The HTTP status when it is known apart from the text; agents only carry it at the start of the text.
 */
export function recognizeZhishuSiteError(text: string, status?: number): ZhishuSiteError | null {
  if (!isZhishuManaged()) return null
  const known = SITE_ERRORS.find(({ pattern }) => pattern.test(text))
  if (known) return { category: known.category, i18nKey: known.i18nKey ?? `error.diagnosis.${known.category}` }
  if ((status ?? extractHttpStatus(text)) === 413) return { category: 'payload', i18nKey: 'error.diagnosis.payload' }
  return null
}
