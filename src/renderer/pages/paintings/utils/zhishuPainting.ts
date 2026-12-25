import { isZhishuManaged, ZHISHU_PROVIDER_ID } from '@shared/data/presets/zhishu'

import type { PaintingData } from '../model/types/paintingData'
import type { ModelOption } from '../model/types/paintingModel'

/**
 * Whether this painting runs on the site's image group (see `useZhishuImageModels`), whose GPT image models all
 * take input images; their rows may be missing from the local model list, so the upload gate cannot read them there.
 */
export function isZhishuPainting(providerId: string | undefined): boolean {
  return isZhishuManaged() && providerId === ZHISHU_PROVIDER_ID
}

export function zhishuImageModelOption(model: string): ModelOption {
  return { label: model, value: model, isEnabled: true }
}

/**
 * A saved painting keeps no parameters, only the size it asked for. Putting that back makes 「照原样再画」 and
 * 「接着改这张」 keep the picture's shape instead of falling back to the default size.
 */
export function zhishuSavedParams(
  providerId: string,
  requestedSize: string | undefined
): Pick<PaintingData, 'params'> | undefined {
  if (!isZhishuPainting(providerId) || !requestedSize) return undefined
  if (/^\d+x\d+$/i.test(requestedSize)) return { params: { size: requestedSize } }
  // The banana models' ratios are spelled ASPECT_3_4 in the options.
  if (/^(?:ASPECT_\d+_\d+|\d+:\d+)$/i.test(requestedSize)) return { params: { aspectRatio: requestedSize } }
  if (/^[\d.]+K$/i.test(requestedSize)) return { params: { imageResolution: requestedSize } }
  return undefined
}
