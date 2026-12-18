/**
 * Zhishu build: images reach models through relays on the Zhishu site, and some of them turn away large images —
 * Claude rejects an edge over 8000 px or an image over 5 MB, a DeepSeek line caps one image at 5 MB and a request at
 * 10 MB. An oversized image is scaled down for the model only; the stored attachment and what the chat shows keep
 * the original.
 */

import { loggerService } from '@logger'

const logger = loggerService.withContext('ai:zhishuImageShrink')

/** Longest edge sent to a model; past this models downscale anyway. */
export const ZHISHU_IMAGE_MAX_EDGE = 4096
/**
 * Encoded size sent to a model. Claude counts its 5 MB limit on the base64 text, which is a third larger than the
 * bytes, so 3.5 MiB of bytes (about 4.7 MiB of base64) stays under it with room to spare.
 */
export const ZHISHU_IMAGE_MAX_BYTES = 3.5 * 1024 * 1024
/** What a shrink aims for: encoded size only roughly follows the pixel count, so aim below the cap. */
export const ZHISHU_IMAGE_TARGET_BYTES = ZHISHU_IMAGE_MAX_BYTES * 0.85

const SHRINKABLE_FORMATS = new Set<string>(['jpeg', 'png', 'webp'])

/**
 * Longest edge an image is scaled to before it goes to a model, or `null` when it already fits.
 * Encoded size grows roughly with the pixel count, so an image too heavy for its size shrinks by the square root.
 */
export function zhishuImageTargetEdge(width: number, height: number, byteLength: number): number | null {
  const longEdge = Math.max(width, height)
  if (!(longEdge > 0)) return null
  if (longEdge <= ZHISHU_IMAGE_MAX_EDGE && byteLength <= ZHISHU_IMAGE_MAX_BYTES) return null
  const edgeScale = Math.min(1, ZHISHU_IMAGE_MAX_EDGE / longEdge)
  const byteScale = Math.min(1, Math.sqrt(ZHISHU_IMAGE_TARGET_BYTES / byteLength))
  return Math.max(1, Math.floor(longEdge * Math.min(edgeScale, byteScale)))
}

/**
 * The image re-encoded small enough for the site's relays, or `null` to send it as it is: it already fits, it is
 * animated or a format this does not re-encode, or shrinking failed.
 */
export async function shrinkImageForZhishu(
  bytes: Buffer,
  limitInputPixels: number
): Promise<{ data: Buffer; mediaType: string } | null> {
  try {
    const sharp = (await import('sharp')).default
    // Same leniency as the attachment check before this: JPEGs with only decoder warnings still shrink.
    const metadata = await sharp(bytes, { failOn: 'error', limitInputPixels }).metadata()
    if (!SHRINKABLE_FORMATS.has(metadata.format) || (metadata.pages ?? 1) > 1) return null
    const edge = zhishuImageTargetEdge(metadata.width, metadata.height, bytes.length)
    if (edge === null) return null
    // autoOrient bakes the EXIF rotation into the pixels; the re-encode drops the tag that carried it.
    let data = await sharp(bytes, { failOn: 'error', limitInputPixels })
      .autoOrient()
      .resize(edge, edge, { fit: 'inside', withoutEnlargement: true })
      .toBuffer()
    let mediaType = `image/${metadata.format}`
    // A large PNG/WebP photo can stay heavy at the new size; JPEG brings it down unless it really uses transparency
    // (screenshots often carry an alpha channel that is fully opaque).
    if (data.length > ZHISHU_IMAGE_MAX_BYTES && metadata.format !== 'jpeg') {
      const opaque = !metadata.hasAlpha || (await sharp(data).stats()).isOpaque
      if (opaque) {
        data = await sharp(data).flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer()
        mediaType = 'image/jpeg'
      }
    }
    // Still over (transparency that has to stay PNG/WebP, or a busy photo): one more resize aimed at the target.
    if (data.length > ZHISHU_IMAGE_MAX_BYTES) {
      const current = await sharp(data).metadata()
      const smaller = Math.max(
        1,
        Math.floor(Math.max(current.width, current.height) * Math.sqrt(ZHISHU_IMAGE_TARGET_BYTES / data.length))
      )
      data = await sharp(data).resize(smaller, smaller, { fit: 'inside', withoutEnlargement: true }).toBuffer()
    }
    return { data, mediaType }
  } catch (error) {
    logger.warn('Failed to shrink an oversized image; sending the original', {
      reason: error instanceof Error ? error.message : String(error)
    })
    return null
  }
}
