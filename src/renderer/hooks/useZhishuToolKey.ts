import useSWR from 'swr'

import { ipcApi } from '@renderer/ipc'
import type { ZhishuToolKey } from '@shared/ipc/schemas/zhishu'
import { zhishuToolFor } from '@shared/utils/cliConfig'

/**
 * The site's per-tool key a Zhishu-build CLI config is written with (see `zhishuToolFor`). `applies` is false for
 * upstream builds and other providers; while it applies, `toolKey` stays undefined until loaded or `failed`.
 */
export function useZhishuToolKey(
  cliTool: string,
  providerId: string | undefined
): { applies: boolean; toolKey?: ZhishuToolKey; failed: boolean } {
  const tool = providerId ? zhishuToolFor(cliTool, providerId) : undefined
  // A refusal (say, the token limit) would not change on retry, and the site rate-limits this call.
  const { data, error } = useSWR(
    tool ? (['zhishu/tool-key', tool] as const) : null,
    ([, key]) => ipcApi.request('zhishu.get_tool_key', { tool: key }),
    { shouldRetryOnError: false }
  )
  return { applies: !!tool, toolKey: data, failed: !!error }
}
