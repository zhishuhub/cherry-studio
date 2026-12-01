import useSWR from 'swr'

import { ipcApi } from '@renderer/ipc'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

/**
 * The models of the site's image group, which the Zhishu build paints with on the site's image key (main swaps it in
 * for the painting page and the chat/agent image tool). `models` is undefined outside the Zhishu build and while
 * loading; `failed` says the site could not be asked. Shares the painting page's SWR key and data shape.
 */
export function useZhishuImageGroupModels(): { models?: string[]; failed: boolean; retry: () => void } {
  // A refusal would not change on retry, and the site rate-limits this call.
  const { data, error, mutate } = useSWR(
    isZhishuManaged() ? (['zhishu/tool-key', 'image'] as const) : null,
    async ([, tool]) => {
      const { model, models } = await ipcApi.request('zhishu.get_tool_key', { tool })
      return { model, models }
    },
    { shouldRetryOnError: false }
  )
  return { models: data?.models, failed: Boolean(error), retry: () => void mutate() }
}
