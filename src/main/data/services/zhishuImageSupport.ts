import { isZhishuManaged, ZHISHU_PROVIDER_ID } from '@shared/data/presets/zhishu'
import type { ImageGenerationSupport } from '@shared/data/types/model'

/**
 * Every image model the site serves also edits pictures, but the bundled catalog lists most of them (gpt-image-2, both
 * 2.5, banana) as "generate" only, and does not know the newest ones at all. Without an `edit` mode the painting page
 * silently drops the painted area and the chat tool refuses to edit, so the missing mode is added here, with the same
 * options as drawing from scratch.
 */
export function withZhishuImageEdit(
  providerId: string,
  support: ImageGenerationSupport | null
): ImageGenerationSupport | null {
  if (!isZhishuManaged() || providerId !== ZHISHU_PROVIDER_ID || support?.modes.edit) return support
  const generate = support?.modes.generate ?? { supports: {} }
  return { ...support, modes: { ...support?.modes, generate, edit: generate } }
}
