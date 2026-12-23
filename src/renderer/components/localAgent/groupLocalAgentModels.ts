import type { LocalAgentModelOption } from '@renderer/hooks/agent/useLocalAgentModelSelection'
import { getSearchMatchScore } from '@renderer/utils/model'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import { isUniqueModelId, parseUniqueModelId } from '@shared/data/types/model'

type ModelEntry = { key: string; label: string; model?: LocalAgentModelOption; score: number }
type ModelGroup = { key: string; label: string; entries: ModelEntry[] }

const GATEWAY_MODEL_PREFIX = 'gateway-model:'

/** The model name inside a raw gateway option id (`gateway-model:<provider>::<model>`); other labels pass through. */
export function plainLocalAgentModelLabel(label: string): string {
  const id = label.startsWith(GATEWAY_MODEL_PREFIX) ? label.slice(GATEWAY_MODEL_PREFIX.length) : label
  return isUniqueModelId(id) ? parseUniqueModelId(id).modelId : id
}

export function groupLocalAgentModels(
  models: LocalAgentModelOption[],
  {
    officialLabel,
    ungroupedLabel,
    followCliLabel,
    value,
    search
  }: { officialLabel: string; ungroupedLabel: string; followCliLabel?: string; value?: string; search: string }
) {
  const official: ModelGroup = { key: 'native', label: officialLabel, entries: [] }
  const providers = new Map<string, ModelGroup>()
  const query = search.trim()
  // Zhishu lists only the site's models: a selection still loading or gone from the site group is no CLI subscription.
  const zhishu = isZhishuManaged()
  const options =
    value && !zhishu && !models.some((model) => model.id === value) ? [{ id: value, name: value }, ...models] : models
  for (const model of followCliLabel ? [undefined, ...options] : options) {
    const gateway = model?.source === 'gateway'
    const groupLabel = gateway ? (model.group ?? ungroupedLabel) : officialLabel
    const name = model ? model.name || model.id : followCliLabel
    const label = name && zhishu ? plainLocalAgentModelLabel(name) : name
    if (!label) continue
    const score = query
      ? getSearchMatchScore(query, [
          { value: label, weight: 0, allowAbbreviation: true },
          { value: model?.apiModelId, weight: 1, allowAbbreviation: true },
          { value: model?.id, weight: 1, allowAbbreviation: true },
          { value: groupLabel, weight: 2, allowPinyin: true }
        ])
      : 0
    if (score === null) continue
    const entry = { key: model ? `model:${model.id}` : 'follow-cli', model, label, score }
    if (!gateway) {
      official.entries.push(entry)
      continue
    }
    const key = `provider:${model.providerId ?? groupLabel}`
    const group = providers.get(key)
    if (group) group.entries.push(entry)
    else providers.set(key, { key, label: groupLabel, entries: [entry] })
  }
  const groups = [...providers.values()].sort((a, b) => a.label.localeCompare(b.label))
  if (official.entries.length) groups.unshift(official)
  if (query) {
    for (const group of groups) group.entries.sort((a, b) => a.score - b.score)
  }
  return groups
}
