import { isZhishuManaged, ZHISHU_KEPT_PROVIDER_IDS } from '@shared/data/presets/zhishu'

const RETIRED_PROVIDER_IDS = new Set(['cephalon', 'github', 'hunyuan', 'tencent-cloud-ti', 'tokenflux', 'yi'])

/** Providers whose upstream services are no longer available. */
export function isRetiredProvider(providerId: string | null | undefined, presetProviderId?: string | null): boolean {
  // Zhishu Workbench talks to its own site only: every other provider is hidden everywhere.
  if (isZhishuManaged()) return providerId != null && !ZHISHU_KEPT_PROVIDER_IDS.has(providerId)
  return (
    (providerId != null && RETIRED_PROVIDER_IDS.has(providerId)) ||
    (presetProviderId != null && RETIRED_PROVIDER_IDS.has(presetProviderId))
  )
}
