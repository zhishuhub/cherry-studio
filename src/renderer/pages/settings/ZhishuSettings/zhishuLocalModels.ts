import { ipcApi } from '@renderer/ipc'
import type { LocalModelBundleId, LocalModelCapability } from '@shared/data/presets/localModel'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

type ListedModel = { id: LocalModelBundleId; capability: LocalModelCapability }

/**
 * The local models worth listing. Embeddings only serve the knowledge base, which the Zhishu build does not have, so
 * that model (over 600 MB) shows only while its files are on the disk, to be deleted.
 */
export async function usefulLocalModels(models: ListedModel[]): Promise<ListedModel[]> {
  if (!isZhishuManaged()) return models
  const useful = await Promise.all(
    models.map(async ({ id, capability }) => {
      if (capability !== 'embedding') return true
      try {
        const { status } = await ipcApi.request('local_model.get_status', { id })
        return status !== 'not_downloaded' && status !== 'unsupported'
      } catch {
        // Its row asks again and says what is wrong; the other models must not vanish with it.
        return true
      }
    })
  )
  return models.filter((_, index) => useful[index])
}
