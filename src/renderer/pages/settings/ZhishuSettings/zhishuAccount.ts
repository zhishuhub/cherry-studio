import { mutate } from 'swr'

import { dataApiService } from '@data/DataApiService'
import { preferenceService } from '@data/PreferenceService'
import { loggerService } from '@logger'
import { ipcApi } from '@renderer/ipc'
import {
  chunkArray,
  fetchResolvedProviderModels,
  resolveCreateModelEndpointTypes,
  toCreateModelDto
} from '@renderer/pages/settings/ProviderSettings'
import { isProtectedBuiltinAgentRole } from '@shared/ai/builtinAgent'
import { MODELS_RECONCILE_MAX_ITEMS } from '@shared/data/api/schemas/models'
import type { UnifiedPreferenceType } from '@shared/data/preference/preferenceTypes'
import { CHERRYAI_DEFAULT_UNIQUE_MODEL_ID } from '@shared/data/presets/cherryai'
import { ZHISHU_PROVIDER_ID } from '@shared/data/presets/zhishu'
import type { Model, UniqueModelId } from '@shared/data/types/model'
import type { ZhishuStatus } from '@shared/ipc/schemas/zhishu'
import { LATEST_PRIVACY_POLICY_VERSION } from '@shared/utils/constants'

import { pickDefaultModel, planDefaultModelUpdates } from './zhishuDefaults'

const logger = loggerService.withContext('ZhishuAccount')

/** A sign-in in this window that has not been prepared yet, with the site's recommended model. */
let pendingSignIn: { recommended: string } | null = null
let syncInFlight: Promise<Model[]> | null = null

/**
 * Makes the local model list match what the site offers to this account: new models are added and
 * models the site no longer offers are removed, except ones still set as a default somewhere.
 * Concurrent callers share one run, so a startup refresh never races a sign-in.
 */
export function syncZhishuModels(): Promise<Model[]> {
  syncInFlight ??= runModelSync().finally(() => {
    syncInFlight = null
  })
  return syncInFlight
}

async function runModelSync(): Promise<Model[]> {
  const provider = await dataApiService.get(`/providers/${ZHISHU_PROVIDER_ID}`)
  const { models: remote } = await fetchResolvedProviderModels(ZHISHU_PROVIDER_ID)
  const existing = await dataApiService.get('/models', { query: { providerId: ZHISHU_PROVIDER_ID } })
  const remoteIds = new Set<UniqueModelId>(remote.map((model) => model.id))
  const existingIds = new Set<UniqueModelId>(existing.map((model) => model.id))
  const toAdd = remote
    .filter((model) => model.name?.trim() && !existingIds.has(model.id))
    .map((model) => toCreateModelDto(ZHISHU_PROVIDER_ID, model, resolveCreateModelEndpointTypes(provider, model)))
  const toRemove = existing.filter((model) => !remoteIds.has(model.id)).map((model) => model.id)
  if (toAdd.length === 0 && toRemove.length === 0) return [...existing]

  let models: Model[] = [...existing]
  const addChunks = toAdd.length > 0 ? chunkArray(toAdd, MODELS_RECONCILE_MAX_ITEMS) : [[]]
  for (const [index, chunk] of addChunks.entries()) {
    models = await dataApiService.post(`/providers/${ZHISHU_PROVIDER_ID}/models:reconcile`, {
      body: { toAdd: chunk, toRemove: index === 0 ? toRemove : [] }
    })
  }
  // Reconcile keeps rows that are not backed by a registry preset; drop those one by one.
  const leftover = models.filter((model) => !remoteIds.has(model.id))
  for (const model of leftover) {
    try {
      await dataApiService.delete(`/models/${model.id}`)
    } catch (error) {
      logger.info('Kept a model the site no longer offers (still in use)', { modelId: model.id, error })
    }
  }
  logger.info('Synced Zhishu models', { added: toAdd.length, removed: toRemove.length })
  return leftover.length > 0
    ? await dataApiService.get('/models', { query: { providerId: ZHISHU_PROVIDER_ID } })
    : models
}

/** Points the seeded assistant and built-in agents, which ship on the upstream free model, at `modelId`. */
async function moveSeededResourcesTo(modelId: UniqueModelId): Promise<void> {
  const { items, total } = await dataApiService.get('/assistants', { query: { limit: 2 } })
  const assistant = total === 1 ? items[0] : undefined
  if (assistant && (assistant.modelId === null || assistant.modelId === CHERRYAI_DEFAULT_UNIQUE_MODEL_ID)) {
    await dataApiService.patch(`/assistants/${assistant.id}`, { body: { modelId } })
  }

  const limit = 500
  let page = 1
  let fetched = 0
  let agentTotal = 0
  do {
    const response = await dataApiService.get('/agents', { query: { limit, page } })
    const seeded = response.items.filter(
      (agent) =>
        isProtectedBuiltinAgentRole(agent.configuration?.builtin_role) &&
        (agent.model === null || agent.model === CHERRYAI_DEFAULT_UNIQUE_MODEL_ID)
    )
    await Promise.all(seeded.map((agent) => dataApiService.patch(`/agents/${agent.id}`, { body: { model: modelId } })))
    if (response.items.length === 0) break
    fetched += response.items.length
    agentTotal = response.total
    page += 1
  } while (fetched < agentTotal)
}

const UPSTREAM_BACKUP_FOLDER = '/cherry-studio'
const ZHISHU_BACKUP_FOLDER = '/ZhishuStudio'

/**
 * Settles defaults for the Zhishu account. Idempotent, so it runs on every start: default models
 * that are unset or point outside this account move to the site's recommendation, and the
 * upstream first-run wizard and privacy prompt are marked done (this build sends no usage data).
 */
export async function applyZhishuDefaults(models: Model[], recommended: string): Promise<void> {
  const chosen = pickDefaultModel(models, recommended)
  const { webdavPath, nutstorePath, ...current } = await preferenceService.getMultiple({
    chat: 'chat.default_model_id',
    quick: 'feature.quick_assistant.model_id',
    translate: 'feature.translate.model_id',
    webdavPath: 'data.backup.webdav.path',
    nutstorePath: 'data.backup.nutstore.path'
  })
  const updates: Partial<UnifiedPreferenceType> = {
    'app.onboarding.provider_setup.status': 'completed',
    'app.privacy.data_collection.enabled': false,
    'app.privacy.policy_version': LATEST_PRIVACY_POLICY_VERSION,
    // The upstream default painting provider is hidden here; the Zhishu provider draws through the site.
    'feature.paintings.default_provider': ZHISHU_PROVIDER_ID
  }
  // Cloud backups go to a folder named after this app unless the user picked one.
  if (webdavPath === UPSTREAM_BACKUP_FOLDER) updates['data.backup.webdav.path'] = ZHISHU_BACKUP_FOLDER
  if (nutstorePath === UPSTREAM_BACKUP_FOLDER) updates['data.backup.nutstore.path'] = ZHISHU_BACKUP_FOLDER
  if (chosen) {
    Object.assign(updates, planDefaultModelUpdates(models, current, chosen))
    await moveSeededResourcesTo(chosen.id)
  }
  await preferenceService.setMultiple(updates, { optimistic: false })
}

/** Brings models and defaults in line with the account; the login gate runs it after each sign-in and start. */
export async function prepareZhishuAccount(): Promise<void> {
  const pending = pendingSignIn
  // Per-tool CLI keys belong to the account; a new sign-in must not reuse the previous account's.
  void mutate((key) => Array.isArray(key) && key[0] === 'zhishu/tool-key', undefined, { revalidate: false })
  try {
    // The only search and page-fetch services this build lists. Set before the model sync, whose failure must not
    // leave the upstream defaults (a third-party search the settings no longer show) in place.
    await preferenceService.setMultiple(
      {
        'chat.web_search.default_search_keywords_provider': 'zhishu',
        'chat.web_search.default_fetch_urls_provider': 'fetch'
      },
      { optimistic: false }
    )
    const models = await syncZhishuModels()
    await applyZhishuDefaults(models, pending?.recommended ?? '')
  } finally {
    // Cleared even on failure: the next start prepares again, and the window must not wait forever.
    if (pendingSignIn === pending) pendingSignIn = null
  }
}

/** True between a sign-in in this window and the end of its preparation. */
export function hasPendingZhishuSignIn(): boolean {
  return pendingSignIn !== null
}

/** Browser authorization in main. Models and defaults follow in `prepareZhishuAccount`. */
export async function loginToZhishu(site: string): Promise<ZhishuStatus> {
  const { status, defaultModel } = await ipcApi.request('zhishu.login', { site })
  pendingSignIn = { recommended: defaultModel }
  return status
}

/** In-app sign-in with the account name (or email) and password. */
export async function loginToZhishuWithPassword(
  site: string,
  username: string,
  password: string
): Promise<ZhishuStatus> {
  const { status, defaultModel } = await ipcApi.request('zhishu.password_login', { site, username, password })
  pendingSignIn = { recommended: defaultModel }
  return status
}
