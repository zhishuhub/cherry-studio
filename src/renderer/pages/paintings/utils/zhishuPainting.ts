import { isZhishuManaged, ZHISHU_PROVIDER_ID } from '@shared/data/presets/zhishu'

/**
 * Whether this painting runs on the site's image group (see `useZhishuImageModels`), whose GPT image models all
 * take input images; their rows may be missing from the local model list, so the upload gate cannot read them there.
 */
export function isZhishuPainting(providerId: string | undefined): boolean {
  return isZhishuManaged() && providerId === ZHISHU_PROVIDER_ID
}
