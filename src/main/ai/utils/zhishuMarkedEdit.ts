import { MAX_IMAGE_EDIT_INPUT_PIXELS } from './normalizeImageEditInputs'
import { ZHISHU_REFERENCE_MAX_PIXELS } from './zhishuHugeReferences'

/** The marked copy only shows where to edit, so it need not carry a photo's full resolution. */
const MAX_EDGE = 2048
const MARK_OPACITY = 0.6

const MARK_INSTRUCTION =
  'The first image is the original to edit. The last image is the same picture with a translucent red overlay marking ' +
  'the only area to change. Make the change inside the marked area, keep everything outside it exactly the same, and ' +
  'do not draw the red overlay in the result.'

const DATA_URL = /^data:[^,]*;base64,/i

function decode(dataUrl: string): Buffer {
  const match = DATA_URL.exec(dataUrl)
  if (!match) throw new Error('A painted edit needs the image and the mask as base64 data URLs')
  return Buffer.from(dataUrl.slice(match[0].length), 'base64')
}

const toJpegDataUrl = (bytes: Buffer) => `data:image/jpeg;base64,${bytes.toString('base64')}`

/**
 * The site's GPT image upstreams ignore the `mask` field: an edit lands wherever the model likes. They do follow a copy
 * of the picture with the painted area in red, sent as one more reference image with a line saying what it means.
 * `mask` is the painting editor's export: white is the area to change, over the image as displayed.
 */
export async function toMarkedEdit(
  prompt: string,
  images: readonly string[],
  mask: string
): Promise<{ prompt: string; images: string[] }> {
  const [original, ...references] = images
  const bytes = decode(original)
  const sharp = (await import('sharp')).default
  const options = { limitInputPixels: MAX_IMAGE_EDIT_INPUT_PIXELS }
  const { format, orientation = 1 } = await sharp(bytes, options).metadata()
  // Chromium ignores WebP EXIF orientation, so the mask was painted over the original pixels.
  const turned = format !== 'webp' && orientation > 1
  const upright = turned ? await sharp(bytes, options).autoOrient().jpeg({ quality: 95 }).toBuffer() : bytes

  const base = await sharp(upright, options)
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .png()
    .toBuffer({ resolveWithObject: true })
  const { width, height } = base.info
  // The mask is as large as the picture was before `shrinkHugeReferences`.
  const alpha = await sharp(decode(mask), { limitInputPixels: ZHISHU_REFERENCE_MAX_PIXELS })
    .resize(width, height, { fit: 'fill' })
    .removeAlpha()
    .greyscale()
    .linear(MARK_OPACITY, 0)
    .toColourspace('b-w')
    .raw()
    .toBuffer()
  const overlay = await sharp({ create: { width, height, channels: 3, background: '#ff0000' } })
    .joinChannel(alpha, { raw: { width, height, channels: 1 } })
    .png()
    .toBuffer()
  const marked = await sharp(base.data)
    .composite([{ input: overlay }])
    .jpeg({ quality: 90 })
    .toBuffer()

  return {
    prompt: `${prompt}\n\n${MARK_INSTRUCTION}`,
    images: [turned ? toJpegDataUrl(upright) : original, ...references, toJpegDataUrl(marked)]
  }
}
