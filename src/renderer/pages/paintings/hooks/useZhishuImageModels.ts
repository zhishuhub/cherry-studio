import useSWR, { mutate } from 'swr'

import { ipcApi } from '@renderer/ipc'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

import type { ModelOption } from '../model/types/paintingModel'

/** Same SWR key family as the code tools' site keys, so signing in again drops it too. */
const ZHISHU_IMAGE_KEY = ['zhishu/tool-key', 'image'] as const

export interface ZhishuImageModels {
  /** The model the site's image one-click setup uses; a new painting starts on it. */
  model: string
  models: string[]
}

async function loadZhishuImageModels(): Promise<ZhishuImageModels> {
  const { model, models } = await ipcApi.request('zhishu.get_tool_key', { tool: 'image' })
  return { model, models }
}

/** Asks the site again outside a render (say, before generating) and shares the answer with the hooks. */
export async function refreshZhishuImageModels(): Promise<ZhishuImageModels> {
  const image = await loadZhishuImageModels()
  await mutate(ZHISHU_IMAGE_KEY, image, { revalidate: false })
  return image
}

export function zhishuImageModelOption(model: string): ModelOption {
  return { label: model, value: model, isEnabled: true }
}

/**
 * The Zhishu build paints with the site's image key on its image group only (main swaps the key in), so the
 * painting models are that group's, not the account's. `image` is undefined outside the Zhishu build and while
 * loading; `failed` says the site could not be asked.
 */
export function useZhishuImageModels(): { image?: ZhishuImageModels; failed: boolean; retry: () => void } {
  // A refusal would not change on retry, and the site rate-limits this call.
  const { data, error, mutate: revalidate } = useSWR(
    isZhishuManaged() ? ZHISHU_IMAGE_KEY : null,
    loadZhishuImageModels,
    { shouldRetryOnError: false }
  )
  return { image: data, failed: Boolean(error), retry: () => void revalidate() }
}
