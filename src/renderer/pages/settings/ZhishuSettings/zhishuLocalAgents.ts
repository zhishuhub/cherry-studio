import { lt } from 'semver'

import { dataApiService } from '@data/DataApiService'
import { loggerService } from '@logger'
import i18n from '@renderer/i18n/resolver'
import { ipcApi } from '@renderer/ipc'
import { openRoute } from '@renderer/services/mainWindowNavigation'
import { toast } from '@renderer/services/toast'
import type { LocalAgentConfiguration } from '@shared/ai/localAgent'
import { isZhishuCliTool } from '@shared/cliConfig'
import { AGENTS_MAX_LIMIT } from '@shared/data/api/schemas/agents'
import { LOCAL_AGENT_PRESETS } from '@shared/data/presets/localAgents'

const logger = loggerService.withContext('ZhishuLocalAgents')

// Presets whose failure the user has already been told about; later starts retry them without another toast.
const NOTIFIED_FAILURES_KEY = 'zhishu.local_agents.notified_failures'
// Presets that were set up once; deleting one for good must not bring it back on the next start.
const SET_UP_KEY = 'zhishu.local_agents.set_up'
// Tools that stayed too old, with the version they were short of, so the user is told once per version.
const NOTIFIED_OUTDATED_KEY = 'zhishu.local_agents.notified_outdated'

// The first Codex release that knows gpt-6.3-astra. Codex offers reasoning levels only for models its release knows, so
// raise this when the site starts recommending a newer model.
const CODEX_MIN_VERSION = '0.178.0'
// The oldest Claude Code that takes the site's address and key (see `LocalClaudeConnection`); older ones do not start.
const CLAUDE_MIN_VERSION = '2.1.327'
const MIN_VERSIONS = [
  ['codex', CODEX_MIN_VERSION],
  ['claude', CLAUDE_MIN_VERSION]
] as const

let running: Promise<void> | null = null

/**
 * Zhishu build: the coding agents the site issues keys for are ready without a visit to settings. Each start, an
 * agent the user never set up is installed when missing and switched on; ones that exist, are off or archived are
 * left as the user has them. Concurrent callers share one run. Installs are announced once per run, and a failure
 * is shown once per preset with a way to the Coding Tools page.
 */
export function setUpZhishuLocalAgents(refreshAgents: () => Promise<unknown>): Promise<void> {
  running ??= runSetUp(refreshAgents)
    .then(upgradeOldTools)
    .finally(() => {
      running = null
    })
  return running
}

/**
 * Moves a tool older than its `MIN_VERSIONS` entry to the newest release, whether this app, the site's one-click setup
 * or the user's own npm installed it. One installed another way can't be upgraded from here (`canUpgrade` is false);
 * the user is told once what to do about it, as when the upgrade fails.
 */
async function upgradeOldTools(): Promise<void> {
  const notified = readIdSet(NOTIFIED_OUTDATED_KEY)
  for (const [presetId, minVersion] of MIN_VERSIONS) {
    try {
      const { current, latest, canUpgrade } = await ipcApi.request('ai.local_agents.version', {
        presetId,
        latest: true
      })
      // Offline the newest version is unknown; the next start looks again.
      if (!current || !latest || !lt(current, minVersion)) continue
      if (canUpgrade) {
        const upgraded = await ipcApi.request('ai.local_agents.install', { presetId, targetVersion: latest })
        if (upgraded.ok) {
          logger.info('Upgraded a coding tool', { presetId, from: current, to: latest })
          continue
        }
        logger.warn('Upgrading a coding tool failed', { presetId, from: current, to: latest, reason: upgraded.reason })
      }
      const notice = `${presetId}@${minVersion}`
      if (notified.has(notice)) continue
      notified.add(notice)
      writeIdSet(NOTIFIED_OUTDATED_KEY, notified)
      const name = LOCAL_AGENT_PRESETS.find((preset) => preset.id === presetId)?.name ?? presetId
      toast.warning({
        title: i18n.t('zhishu.cli.outdated', { name }),
        timeout: 15_000,
        action: {
          label: i18n.t('zhishu.cli.open'),
          onClick: () => openRoute('/settings/local-agents', { id: presetId })
        }
      })
    } catch (error) {
      logger.warn('Checking the version of a coding tool failed', { presetId, error })
    }
  }
}

function readIdSet(key: string): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : [])
  } catch {
    return new Set()
  }
}

function writeIdSet(key: string, ids: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify([...ids]))
  } catch (error) {
    logger.warn('Remembering Zhishu agent setup state failed', { key, error })
  }
}

async function runSetUp(refreshAgents: () => Promise<unknown>): Promise<void> {
  const [active, archived] = await Promise.all([
    dataApiService.get('/agents', { query: { limit: AGENTS_MAX_LIMIT } }),
    dataApiService.get('/agents', { query: { inTrash: true, limit: AGENTS_MAX_LIMIT } })
  ])
  const known = new Set([...active.items, ...archived.items].map((agent) => agent.localRuntime?.presetId))
  const setUp = readIdSet(SET_UP_KEY)
  for (const id of known) if (id && isZhishuCliTool(id)) setUp.add(id)
  writeIdSet(SET_UP_KEY, setUp)
  const missing = LOCAL_AGENT_PRESETS.filter(
    (preset) => !preset.retired && isZhishuCliTool(preset.id) && !setUp.has(preset.id)
  )
  // Presets set up since (by hand or by a later run) are forgotten, so a new failure is reported again.
  const notified = new Set([...readIdSet(NOTIFIED_FAILURES_KEY)].filter((id) => missing.some((p) => p.id === id)))
  if (missing.length === 0) return writeIdSet(NOTIFIED_FAILURES_KEY, notified)

  const detections = await ipcApi.request('ai.local_agents.detect', {})
  const needsInstall = (presetId: string) => {
    const detection = detections.find((entry) => entry.presetId === presetId)
    return !detection?.path || !!detection.missingChatExecutable
  }
  const listNames = (names: string[]) => new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(names)
  const announced = missing.filter((preset) => needsInstall(preset.id) && !notified.has(preset.id))
  if (announced.length) {
    toast.info({
      title: i18n.t('zhishu.cli.preparing_title'),
      description: i18n.t('zhishu.cli.preparing_description', { names: listNames(announced.map(({ name }) => name)) })
    })
  }

  const failures: Array<{ presetId: string; name: string; stage: 'install' | 'start' }> = []
  // One at a time: installs share the package manager and the download bandwidth.
  for (const preset of missing) {
    let stage: 'install' | 'start' = 'install'
    try {
      if (needsInstall(preset.id)) {
        const installed = await ipcApi.request('ai.local_agents.install', { presetId: preset.id })
        if (!installed.ok) {
          logger.warn('Installing a Zhishu agent failed', { presetId: preset.id, reason: installed.reason })
          failures.push({ presetId: preset.id, name: preset.name, stage })
          continue
        }
      }
      stage = 'start'
      const localRuntime: LocalAgentConfiguration = { presetId: preset.id, enabled: true, args: [], env: {} }
      const check = await ipcApi.request('ai.local_agents.check', localRuntime)
      if (!check.ok) {
        logger.warn('A Zhishu agent is installed but does not start', { presetId: preset.id, status: check.status })
        failures.push({ presetId: preset.id, name: preset.name, stage })
        continue
      }
      await ipcApi.request('ai.agent.create', { type: 'local', name: preset.name, model: null, localRuntime })
      await refreshAgents()
      notified.delete(preset.id)
      setUp.add(preset.id)
      writeIdSet(SET_UP_KEY, setUp)
      logger.info('Set up a Zhishu agent', { presetId: preset.id })
    } catch (error) {
      logger.warn('Setting up a Zhishu agent failed', { presetId: preset.id, error })
      failures.push({ presetId: preset.id, name: preset.name, stage })
    }
  }

  const unreported = failures.filter((failure) => !notified.has(failure.presetId))
  for (const failure of unreported) notified.add(failure.presetId)
  writeIdSet(NOTIFIED_FAILURES_KEY, notified)
  if (!unreported.length) return
  const namesAt = (stage: 'install' | 'start') =>
    listNames(unreported.filter((failure) => failure.stage === stage).map(({ name }) => name))
  toast.warning({
    title: i18n.t('zhishu.cli.failed_title'),
    description: [
      unreported.some(({ stage }) => stage === 'install') &&
        i18n.t('zhishu.cli.failed_install', { names: namesAt('install') }),
      unreported.some(({ stage }) => stage === 'start') &&
        i18n.t('zhishu.cli.failed_start', { names: namesAt('start') }),
      i18n.t('zhishu.cli.failed_retry')
    ]
      .filter(Boolean)
      .join(' '),
    timeout: 15_000,
    action: {
      label: i18n.t('zhishu.cli.open'),
      onClick: () => openRoute('/settings/local-agents', { id: unreported[0].presetId })
    }
  })
}
