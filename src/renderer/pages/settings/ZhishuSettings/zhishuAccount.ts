import { dataApiService } from '@data/DataApiService'
import { preferenceService } from '@data/PreferenceService'
import { loggerService } from '@logger'
import i18n from '@renderer/i18n/resolver'
import { ipcApi } from '@renderer/ipc'
import {
  chunkArray,
  fetchResolvedProviderModels,
  resolveCreateModelEndpointTypes,
  toCreateModelDto
} from '@renderer/pages/settings/ProviderSettings'
import { toast } from '@renderer/services/toast'
import { openZhishuKeysPage } from '@renderer/services/zhishuAppPage'
import { classifyError } from '@renderer/utils/errorClassifier'
import { serializeToastError } from '@renderer/utils/errorToast'
import { isProtectedBuiltinAgentRole } from '@shared/ai/builtinAgent'
import { ASSISTANTS_MAX_LIMIT } from '@shared/data/api/schemas/assistants'
import { MODELS_BULK_UPDATE_MAX_ITEMS, MODELS_RECONCILE_MAX_ITEMS } from '@shared/data/api/schemas/models'
import type { UnifiedPreferenceType } from '@shared/data/preference/preferenceTypes'
import { CHERRYAI_DEFAULT_UNIQUE_MODEL_ID } from '@shared/data/presets/cherryai'
import { ZHISHU_PROVIDER_ID } from '@shared/data/presets/zhishu'
import { createUniqueModelId, type Model, type UniqueModelId } from '@shared/data/types/model'
import type { ZhishuStatus } from '@shared/ipc/schemas/zhishu'
import { LATEST_PRIVACY_POLICY_VERSION } from '@shared/utils/constants'
import { ZHISHU_SPEND_LIMIT_ERROR_KEY } from '@shared/utils/zhishuSiteError'

import {
  defaultCapabilities,
  findRetiredModels,
  needsPaintingDefault,
  needsSiteModel,
  pickDefaultModel,
  planDefaultModelUpdates
} from './zhishuDefaults'

const logger = loggerService.withContext('ZhishuAccount')

type ZhishuSignIn = { recommended: string }

type ZhishuModelSync = {
  /** The local models after the sync, retired ones included. */
  models: Model[]
  /** Local models the site does not offer now; defaults move off them at once. */
  retired: ReadonlySet<UniqueModelId>
  /** The retired models to delete, see `modelsToDelete`. */
  leaving: ReadonlySet<UniqueModelId>
  account: string
}

const MISSING_SINCE_KEY = 'zhishu.models.missing_since'
/** The site and account the local models were last synced with. */
const SYNCED_ACCOUNT_KEY = 'zhishu.models.account'
const MISSING_GRACE_MS = 7 * 24 * 60 * 60 * 1000
const LIST_TIMEOUT_MS = 30_000

/** A sign-in in this window that has not been prepared yet, with the site's recommended model. */
let pendingSignIn: ZhishuSignIn | null = null
/** A sign-in whose preparation failed; a retry or a model refresh still applies its recommended model. */
let failedSignIn: ZhishuSignIn | null = null
let syncInFlight: Promise<ZhishuModelSync> | null = null

/**
 * Adds the models the site offers to this account and reports the ones it stopped offering. Concurrent callers
 * share one run, so a startup refresh never races a sign-in.
 */
function syncZhishuModels(): Promise<ZhishuModelSync> {
  syncInFlight ??= runModelSync().finally(() => {
    syncInFlight = null
  })
  return syncInFlight
}

/**
 * The retired models to delete: the ones missing for a week, or all of them once another account signed in.
 * A model is off the list while its suppliers are down; deleting it then would clear it from assistants and agents.
 */
function modelsToDelete(retired: readonly UniqueModelId[], accountChanged: boolean): Set<UniqueModelId> {
  let missingSince: Record<string, number> = {}
  try {
    missingSince = JSON.parse(localStorage.getItem(MISSING_SINCE_KEY) ?? '{}')
  } catch {
    // Unreadable: every model starts its week again.
  }
  const now = Date.now()
  const next = Object.fromEntries(retired.map((id) => [id, missingSince[id] ?? now]))
  localStorage.setItem(MISSING_SINCE_KEY, JSON.stringify(next))
  return new Set(retired.filter((id) => accountChanged || now - next[id] >= MISSING_GRACE_MS))
}

/**
 * The models the site offers. The listing itself has no time limit, and right after a sign-in the window waits for it:
 * a site that takes the request but never answers would keep the user out of the app.
 */
async function fetchSiteModels(): Promise<Model[]> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('Reading the model list timed out')), LIST_TIMEOUT_MS)
  })
  try {
    const { models } = await Promise.race([fetchResolvedProviderModels(ZHISHU_PROVIDER_ID), timeout])
    return models
  } finally {
    clearTimeout(timer)
  }
}

async function runModelSync(): Promise<ZhishuModelSync> {
  const { site, userName } = await ipcApi.request('zhishu.get_status', { verify: false })
  const account = `${site}|${userName}`
  const syncedAccount = localStorage.getItem(SYNCED_ACCOUNT_KEY)
  // Signing in again to the same account is no change: a model missing right now may be back tomorrow.
  const accountChanged = syncedAccount !== null && syncedAccount !== account
  const provider = await dataApiService.get(`/providers/${ZHISHU_PROVIDER_ID}`)
  const remote = await fetchSiteModels()
  const existing = await dataApiService.get('/models', { query: { providerId: ZHISHU_PROVIDER_ID } })
  const existingIds = new Set<UniqueModelId>(existing.map((model) => model.id))
  const missing = findRetiredModels(existing, new Set<string>(remote.map((model) => model.id)), accountChanged)
  const retired = new Set(missing)
  const leaving = modelsToDelete(missing, accountChanged)
  const toAdd = remote
    .filter((model) => model.name?.trim() && !existingIds.has(model.id))
    .map((model) => {
      const dto = toCreateModelDto(ZHISHU_PROVIDER_ID, model, resolveCreateModelEndpointTypes(provider, model))
      const capabilities = defaultCapabilities(model)
      return capabilities ? { ...dto, capabilities } : dto
    })

  let models: Model[] = [...existing]
  for (const chunk of chunkArray(toAdd, MODELS_RECONCILE_MAX_ITEMS)) {
    models = await dataApiService.post(`/providers/${ZHISHU_PROVIDER_ID}/models:reconcile`, {
      body: { toAdd: chunk, toRemove: [] }
    })
  }
  // Rows added before unknown models got default capabilities.
  const patches = models.flatMap((model) => {
    const capabilities = defaultCapabilities(model)
    return capabilities ? [{ uniqueModelId: model.id, patch: { capabilities } }] : []
  })
  for (const chunk of chunkArray(patches, MODELS_BULK_UPDATE_MAX_ITEMS)) {
    await dataApiService.patch('/models', { body: chunk })
  }
  if (patches.length > 0) models = await dataApiService.get('/models', { query: { providerId: ZHISHU_PROVIDER_ID } })
  logger.info('Synced Zhishu models', {
    added: toAdd.length,
    patched: patches.length,
    retired: retired.size,
    leaving: leaving.size
  })
  return { models, retired, leaving, account }
}

/** Deletes retired models, except ones still set as a default (the painting default included). */
async function removeRetiredModels(retired: ReadonlySet<UniqueModelId>): Promise<void> {
  if (retired.size === 0) return
  const defaults = await preferenceService.getMultiple({
    chat: 'chat.default_model_id',
    quick: 'feature.quick_assistant.model_id',
    translate: 'feature.translate.model_id',
    painting: 'feature.paintings.default_model_id'
  })
  const inUse = new Set<string | null>(Object.values(defaults))
  for (const modelId of retired) {
    if (inUse.has(modelId)) continue
    try {
      await dataApiService.delete(`/models/${modelId}`)
    } catch (error) {
      logger.info('Kept a model the site no longer offers (still in use)', { modelId, error })
    }
  }
}

/** Models, then defaults, then removals: defaults move off a retired model before it is deleted. */
async function refreshZhishuModels(signIn: ZhishuSignIn | null): Promise<void> {
  const { models, retired, leaving, account } = await syncZhishuModels()
  await applyZhishuDefaults(
    models.filter((model) => !retired.has(model.id)),
    signIn?.recommended ?? '',
    leaving
  )
  await removeRetiredModels(leaving)
  localStorage.setItem(SYNCED_ACCOUNT_KEY, account)
  if (failedSignIn === signIn) failedSignIn = null
  // However it was started, a failure notice still up is out of date now.
  closeZhishuSyncFailure()
}

/** 「刷新模型列表」: the same model sync, defaults and clean-up as on start. */
export function refreshZhishuAccountModels(): Promise<void> {
  return refreshZhishuModels(failedSignIn)
}

const SYNC_FAILURE_TOAST = 'zhishu-model-sync-failed'
/** The one retry a failure notice makes by itself, once the computer is online or the user is back from the website. */
let pendingRetry: { event: 'online' | 'focus'; retry: () => void } | null = null

function retryOn(event: 'online' | 'focus', retry: () => void): void {
  dropPendingRetry()
  pendingRetry = { event, retry }
  window.addEventListener(event, retry, { once: true })
}

function dropPendingRetry(): void {
  if (pendingRetry) window.removeEventListener(pendingRetry.event, pendingRetry.retry)
  pendingRetry = null
}

/** i18n key of the cause where the error tells it. */
function syncFailureReason(error: unknown): string | undefined {
  const { category, i18nKey } = classifyError(serializeToastError(error))
  // The site's own refusals, such as a disabled account.
  if (i18nKey.startsWith('zhishu.')) return i18nKey
  if (category === 'network' || category === 'proxy') return 'zhishu.error.network'
  if (category === 'auth') return 'zhishu.error.signed_out'
  return category === 'unknown' ? undefined : i18nKey
}

/** Takes the notice down: the models are in, or the account it was about signed out. */
export function closeZhishuSyncFailure(): void {
  dropPendingRetry()
  toast.closeToast(SYNC_FAILURE_TOAST)
}

/**
 * A notice that stays until dismissed: the site's models could not be read, with a retry. The app often starts before
 * the computer is online, so a site out of reach is also tried again as soon as the network is back.
 */
export async function showZhishuSyncFailure(error: unknown, retry: () => void): Promise<void> {
  let reason = syncFailureReason(error)
  // The site refuses a revoked key and a used-up spending limit in the same words; main asks which one it is.
  const verify = reason === 'zhishu.error.signed_out'
  const status = await ipcApi.request('zhishu.get_status', { verify }).catch(() => null)
  // Signed out by now, so the login page is up; it says why when the key was refused.
  if (status?.loggedIn === false) return
  // Still signed in after that check, so signing in again would not help either.
  if (verify) reason = status?.spendLimitReached ? ZHISHU_SPEND_LIMIT_ERROR_KEY : undefined
  const retryNow = () => {
    closeZhishuSyncFailure()
    retry()
  }
  const raiseLimit = () => {
    retryOn('focus', retryNow)
    void openZhishuKeysPage()
  }
  dropPendingRetry()
  if (reason === 'zhishu.error.network') retryOn('online', retryNow)
  toast.error({
    key: SYNC_FAILURE_TOAST,
    title: i18n.t('zhishu.error.models_sync_failed'),
    description: reason && i18n.t(reason),
    timeout: 0,
    action:
      reason === ZHISHU_SPEND_LIMIT_ERROR_KEY
        ? { label: i18n.t('zhishu.account.raise_limit'), onClick: raiseLimit }
        : { label: i18n.t('common.retry'), onClick: retryNow }
  })
}

/**
 * Points every assistant that cannot chat here (see `needsSiteModel`) at `modelId`, not just a lone seeded one: users
 * who added assistants before the site listed any model kept the default one on the hidden upstream free model.
 */
async function moveStrandedAssistantsTo(modelId: UniqueModelId, leaving: ReadonlySet<string>): Promise<void> {
  let page = 1
  let fetched = 0
  let total = 0
  do {
    const response = await dataApiService.get('/assistants', { query: { limit: ASSISTANTS_MAX_LIMIT, page } })
    const stranded = response.items.filter(
      ({ modelId: current }) => needsSiteModel(current) || leaving.has(current ?? '')
    )
    await Promise.all(
      stranded.map((assistant) => dataApiService.patch(`/assistants/${assistant.id}`, { body: { modelId } }))
    )
    if (response.items.length === 0) break
    fetched += response.items.length
    total = response.total
    page += 1
  } while (fetched < total)
}

/**
 * Points assistants that cannot chat here, built-in agents shipped on the upstream free model, and anything on a model
 * about to be deleted at `modelId`.
 */
async function moveSeededResourcesTo(modelId: UniqueModelId, leaving: ReadonlySet<string>): Promise<void> {
  await moveStrandedAssistantsTo(modelId, leaving)

  const limit = 500
  let page = 1
  let fetched = 0
  let agentTotal = 0
  do {
    const response = await dataApiService.get('/agents', { query: { limit, page } })
    const seeded = response.items.filter(
      (agent) =>
        leaving.has(agent.model ?? '') ||
        (isProtectedBuiltinAgentRole(agent.configuration?.builtin_role) &&
          (agent.model === null || agent.model === CHERRYAI_DEFAULT_UNIQUE_MODEL_ID))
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
const UPSTREAM_SELECTION_SEARCH = 'Google|https://www.google.com/search?q={{queryString}}'
const ZHISHU_SELECTION_SEARCH = 'Baidu|https://www.baidu.com/s?wd={{queryString}}'

/**
 * Settles defaults for the Zhishu account. Idempotent, so it runs on every start: default models
 * that are unset or not among `models` (the account's models the site still offers) move to the
 * site's recommendation, the painting default takes the site's image model, and the upstream
 * first-run wizard and privacy prompt are marked done (this build sends no usage data).
 */
export async function applyZhishuDefaults(
  models: Model[],
  recommended: string,
  leaving: ReadonlySet<string> = new Set()
): Promise<void> {
  const chosen = pickDefaultModel(models, recommended)
  const { webdavPath, nutstorePath, painting, selectionActions, ...current } = await preferenceService.getMultiple({
    chat: 'chat.default_model_id',
    quick: 'feature.quick_assistant.model_id',
    translate: 'feature.translate.model_id',
    painting: 'feature.paintings.default_model_id',
    webdavPath: 'data.backup.webdav.path',
    nutstorePath: 'data.backup.nutstore.path',
    selectionActions: 'feature.selection.action_items'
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
  // Google does not open in mainland China: the selection toolbar's search starts on Baidu unless the user changed it.
  if (selectionActions.some((item) => item.searchEngine === UPSTREAM_SELECTION_SEARCH)) {
    updates['feature.selection.action_items'] = selectionActions.map((item) =>
      item.searchEngine === UPSTREAM_SELECTION_SEARCH ? { ...item, searchEngine: ZHISHU_SELECTION_SEARCH } : item
    )
  }
  if (needsPaintingDefault(painting)) {
    try {
      const { model } = await ipcApi.request('zhishu.get_tool_key', { tool: 'image' })
      if (model) updates['feature.paintings.default_model_id'] = createUniqueModelId(ZHISHU_PROVIDER_ID, model)
    } catch (error) {
      // Only the image tool waits on this; the painting page asks the site again on its own.
      logger.warn('Reading the site image model failed', error as Error)
    }
  }
  if (chosen) {
    Object.assign(updates, planDefaultModelUpdates(models, current, chosen))
    await moveSeededResourcesTo(chosen.id, leaving)
  }
  await preferenceService.setMultiple(updates, { optimistic: false })
}

/** Brings models and defaults in line with the account; the login gate runs it after each sign-in and start. */
export async function prepareZhishuAccount(): Promise<void> {
  const pending = pendingSignIn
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
    await refreshZhishuModels(pending ?? failedSignIn)
  } catch (error) {
    if (pending && pendingSignIn === pending) failedSignIn = pending
    throw error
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
  failedSignIn = null
  return status
}

/** Sign-in with a login code copied on the website. */
export async function loginToZhishuWithCode(code: string): Promise<ZhishuStatus> {
  const { status, defaultModel } = await ipcApi.request('zhishu.code_login', { code })
  pendingSignIn = { recommended: defaultModel }
  failedSignIn = null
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
  failedSignIn = null
  return status
}
