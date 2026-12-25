import { isZhishuManaged } from '@shared/data/presets/zhishu'
import type { FileUIPart } from '@shared/data/types/message'

const BMP_MEDIA_TYPE = /^image\/(?:x-(?:ms-)?)?bmp$/i

/**
 * Zhishu build: none of the site's models take BMP images, and one in the history would fail every later message too.
 * Always false in the upstream build.
 */
export function isZhishuUnsupportedImage(mediaType: string): boolean {
  return isZhishuManaged() && BMP_MEDIA_TYPE.test(mediaType)
}

/** What the model reads in place of a BMP image, so its answer tells the user what to do. */
export function zhishuBmpNote(part: FileUIPart): { type: 'text'; text: string } | undefined {
  if (!isZhishuUnsupportedImage(part.mediaType)) return undefined
  return {
    type: 'text',
    text:
      `[image attachment "${part.filename ?? 'image'}" omitted: BMP images can't be read. ` +
      'Tell the user to save it as PNG or JPG and send it again.]'
  }
}
