import { shrinkImageForZhishu } from '../messages/zhishuImageShrink'
import { MAX_IMAGE_EDIT_INPUT_PIXELS } from './normalizeImageEditInputs'

/** About 16384 × 16384, sharp's own ceiling: a 200-megapixel phone photo and a poster scan fit. */
export const ZHISHU_REFERENCE_MAX_PIXELS = 268_402_689

const DATA_URL = /^data:[^,]*;base64,/i

async function shrinkHugeReference(image: string): Promise<string> {
  const prefix = DATA_URL.exec(image)
  if (!prefix) return image
  const bytes = Buffer.from(image.slice(prefix[0].length), 'base64')
  const sharp = (await import('sharp')).default
  // Only the header is read here. What cannot be read goes on unchanged, for the steps after this to judge.
  const size = await sharp(bytes, { limitInputPixels: ZHISHU_REFERENCE_MAX_PIXELS })
    .metadata()
    .catch(() => null)
  if (!size || size.width * size.height <= MAX_IMAGE_EDIT_INPUT_PIXELS) return image
  const shrunk = await shrinkImageForZhishu(bytes, ZHISHU_REFERENCE_MAX_PIXELS)
  return shrunk ? `data:${shrunk.mediaType};base64,${shrunk.data.toString('base64')}` : image
}

/**
 * Zhishu build: a reference picture over 100 megapixels made the whole run fail on this computer with "Input image
 * exceeds pixel limit". Models scale pictures down far below that anyway, so a smaller copy is sent instead; every
 * other picture goes out as it is.
 */
export async function shrinkHugeReferences(images: readonly string[], signal?: AbortSignal): Promise<string[]> {
  const sent: string[] = []
  // One after another, so several huge photos do not decode at once.
  for (const image of images) {
    signal?.throwIfAborted()
    sent.push(await shrinkHugeReference(image))
  }
  return sent
}
