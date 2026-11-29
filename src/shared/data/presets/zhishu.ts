/**
 * Zhishu Workbench (智枢工作台): this build is the official desktop client of the Zhishu
 * website. The user signs in with their website account in the browser; the app then
 * talks to that site only, through a single locked provider.
 *
 * Every Zhishu-specific behavior is gated by `isZhishuManaged()`. Builds define
 * `__ZHISHU_MANAGED__` (see electron.vite.config.ts); tests leave it undefined, so the
 * upstream Cherry Studio behavior and its tests keep working unchanged.
 */

import { LOCAL_EMBEDDING_PROVIDER_ID } from '@shared/data/presets/localEmbedding'

declare const __ZHISHU_MANAGED__: boolean | undefined

export function isZhishuManaged(): boolean {
  return typeof __ZHISHU_MANAGED__ !== 'undefined' && __ZHISHU_MANAGED__
}

/** Product name in text users and models read. */
export const APP_DISPLAY_NAME = isZhishuManaged() ? '智枢工作台' : 'Cherry Studio'
/** Product name where only Latin-1 is allowed (HTTP headers) or other software reads it (MCP client info). */
export const APP_LATIN_NAME = isZhishuManaged() ? 'Zhishu Workbench' : 'Cherry Studio'

/** The built-in assistant's name and avatar in the Zhishu build, both when seeded and when its package is read. */
export const ZHISHU_ASSISTANT_NAME = { 'en-US': 'Zhishu Assistant', 'zh-CN': '智枢助手' } as const
export const ZHISHU_ASSISTANT_AVATAR = '🤖'

/** UI languages the Zhishu build ships. */
export const ZHISHU_LANGUAGES: readonly string[] = ['zh-CN', 'en-US']

/** Chinese variants use Simplified Chinese, every other language English. */
export function toZhishuLanguage(language: string): 'zh-CN' | 'en-US' {
  return language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US'
}

/** The single provider row that holds the signed-in account. */
export const ZHISHU_PROVIDER_ID = 'zhishu' as const
export const ZHISHU_PROVIDER_NAME = '智枢' as const
/** The provider row reuses the New API preset so per-model protocol routing keeps working. */
export const ZHISHU_PRESET_PROVIDER_ID = 'new-api' as const
/** Local, keyless providers that stay usable next to the Zhishu provider. */
export const ZHISHU_KEPT_PROVIDER_IDS: ReadonlySet<string> = new Set([ZHISHU_PROVIDER_ID, LOCAL_EMBEDDING_PROVIDER_ID])

export const ZHISHU_DEFAULT_SITE = 'https://zhishuhub.com' as const
/** App Square listing of this app on the website: version check and download page. */
export const ZHISHU_APP_KEY = 'zsgzt262' as const

/** Normalizes what the user typed as their site into an http(s) origin, or null when it is not one. */
export function normalizeZhishuSite(input: string): string | null {
  const text = input.trim()
  if (!text) return null
  let url: URL
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return null
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !url.hostname || url.username) return null
  return url.origin
}
