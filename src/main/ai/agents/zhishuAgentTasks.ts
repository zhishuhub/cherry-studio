/**
 * What the Zhishu Workbench does differently with scheduled tasks. The upstream task code calls in here behind
 * `isZhishuManaged()`:
 *
 * - tasks spend the signed-in account's balance, so they stop when another account signs in, and a run that comes
 *   due while nobody is signed in, or with the spending limit used up, is skipped instead of failing;
 * - a run missed while the app was closed is made up once, when it was due at a time of day;
 * - the user is told when a task was stopped for them, or skipped because the spending limit is used up.
 */

import { createHash } from 'node:crypto'

import { eq } from 'drizzle-orm'

import { application } from '@application'
import { appStateTable } from '@data/db/schemas/appState'
import type { DbOrTx } from '@data/db/types'
import { DEFAULT_AGENT_TASK_TIMEOUT_MINUTES } from '@data/services/agentTaskDefaults'
import { agentTaskService, isMissedTask, taskPauseReason } from '@data/services/AgentTaskService'
import { jobScheduleService } from '@data/services/JobScheduleService'
import { jobService } from '@data/services/JobService'
import { loggerService } from '@logger'
import { countFiresBetween } from '@main/core/job/runtime/catchUp'
import { t } from '@main/i18n'
import { zhishuAccountEpoch } from '@main/services/zhishu/zhishuAccountEpoch'
import { zhishuAccountService } from '@main/services/zhishu/ZhishuAccountService'
import { notifyTaskSkippedOverLimit } from '@main/services/zhishu/zhishuTaskSpendLimit'
import { ACTIVE_JOB_STATUSES, type JobScheduleSnapshot, type JobSnapshot } from '@shared/data/api/schemas/jobs'
import {
  ZHISHU_ACCOUNT_CHANGED_CANCEL_REASON,
  ZHISHU_ACCOUNT_CHANGED_SKIP_REASON,
  ZHISHU_CATCH_UP_SKIP_REASON,
  ZHISHU_SIGNED_OUT_SKIP_REASON,
  ZHISHU_SPEND_LIMIT_SKIP_REASON,
  ZHISHU_TASK_PAUSED_NOTIFICATION_KIND,
  ZHISHU_TASKS_ACCOUNT_CHANGED_NOTIFICATION_KIND,
  type ZhishuTaskSkipReason
} from '@shared/data/presets/zhishuTasks'

import type { AgentTaskInput, AgentTaskOutput } from './runAgentTask'

const logger = loggerService.withContext('ZhishuAgentTasks')

const AGENT_TASK_TYPE = 'agent.task'
const UPGRADED_STATE_KEY = 'zhishu:agent-tasks-upgraded'
const ACCOUNT_STATE_KEY = 'zhishu:agent-tasks-account'
/** The run limit tasks got when they named none, before this build raised it. */
const OLD_DEFAULT_TIMEOUT_MINUTES = 2

/**
 * How soon an account change stops the tasks; one that comes due earlier checks by itself. Short, so a task the new
 * account sets up right away is not stopped with the old ones; between sign-ins a check only compares a counter.
 */
export const ZHISHU_ACCOUNT_CHECK_MS = 3_000

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
/** Leaves the sign-in and the model list time to settle after a start. */
const CATCH_UP_DELAY_MS = 2 * 60_000
/** A regular run this close makes the missed one pointless. */
const NEXT_RUN_SOON_MS = 2 * HOUR_MS
/** A task due more often is not a time-of-day one: every start of the app would cost an extra run. */
const MAX_RUNS_A_DAY = 4
/** Marks the job of a made-up run in its metadata. */
const CATCH_UP_KEY = 'zhishuCatchUp'

/** False during the first launch with this build, so an update never starts a row of paid runs by itself. */
let catchUpAllowed = false

/** Whose balance the tasks spend. The key is kept as a hash: this row also goes into backups. */
type TaskAccount = { site: string; userName: string; key?: string }

/** The sign-ins and sign-outs already looked at (`zhishuAccountEpoch`): without another one nothing has changed. */
let checkedEpoch: number | undefined

function readState(key: string): unknown {
  return application
    .get('DbService')
    .getDb()
    .select({ value: appStateTable.value })
    .from(appStateTable)
    .where(eq(appStateTable.key, key))
    .get()?.value
}

function writeStateTx(tx: DbOrTx, key: string, value: unknown): void {
  tx.insert(appStateTable)
    .values({ key, value })
    .onConflictDoUpdate({ target: appStateTable.key, set: { value, updatedAt: Date.now() } })
    .run()
}

/** Runs before any task can fire: carries old tasks over once and checks for an account change since last time. */
export function prepareZhishuAgentTasks(): void {
  try {
    catchUpAllowed = readState(UPGRADED_STATE_KEY) !== undefined
    if (!catchUpAllowed) raiseOldTimeouts()
    pauseTasksOfPreviousAccount()
  } catch (error) {
    logger.error('Preparing the scheduled tasks failed; retrying at the next startup', error as Error)
  }
}

/** Two minutes cut most tasks off halfway, after the user had already paid for the first half. */
function raiseOldTimeouts(): void {
  application.get('DbService').withWriteTx((tx) => {
    for (const schedule of jobScheduleService.listAllTx(tx, { type: AGENT_TASK_TYPE })) {
      const template = schedule.jobInputTemplate as Partial<AgentTaskInput> | null
      if (template?.timeoutMinutes !== OLD_DEFAULT_TIMEOUT_MINUTES) continue
      jobScheduleService.updateTx(tx, schedule.id, {
        jobInputTemplate: { ...template, timeoutMinutes: DEFAULT_AGENT_TASK_TIMEOUT_MINUTES }
      })
    }
    writeStateTx(tx, UPGRADED_STATE_KEY, true)
  })
}

/** The account on this computer, or null before the first sign-in. It outlives a sign-out, but then has no key. */
function currentAccount(): TaskAccount | null {
  const { siteKnown, site, userName } = zhishuAccountService.getStatus()
  if (!siteKnown) return null
  const apiKey = zhishuAccountService.getRelayAccess()?.apiKey
  return { site, userName, ...(apiKey ? { key: createHash('sha256').update(apiKey).digest('hex') } : {}) }
}

/**
 * The site hands an account the same key on every sign-in, so an equal key is the same account even under a new name.
 * An unequal one need not be another account: a user who deletes this computer's key on the site gets a new one with
 * the next sign-in. There the name decides.
 */
function isSameAccount(a: TaskAccount, b: TaskAccount): boolean {
  if (a.key !== undefined && a.key === b.key) return true
  return a.site === b.site && b.userName !== '' && a.userName === b.userName
}

/**
 * Stops every task once another account has signed in on this computer: they were set up on the other account's
 * balance. The user is told once and can switch on the ones to keep.
 *
 * @returns the tasks this call paused, or null when it found no other account
 */
export function pauseTasksOfPreviousAccount(): string[] | null {
  const epoch = zhishuAccountEpoch()
  if (epoch === checkedEpoch) return null
  const account = currentAccount()
  const previous = readState(ACCOUNT_STATE_KEY) as TaskAccount | undefined
  // While signed out only a previous account not known yet is still learned from the row it left.
  if (!account || (previous && !account.key)) {
    checkedEpoch = epoch
    return null
  }
  if (!previous || isSameAccount(previous, account)) {
    application.get('DbService').withWriteTx((tx) => writeStateTx(tx, ACCOUNT_STATE_KEY, account))
    checkedEpoch = epoch
    return null
  }

  const jobs = application.get('JobManager')
  const paused = application.get('DbService').withWriteTx((tx) => {
    writeStateTx(tx, ACCOUNT_STATE_KEY, account)
    return jobScheduleService.listAllTx(tx, { type: AGENT_TASK_TYPE }).filter((schedule) => {
      if (taskPauseReason(schedule) === 'owner-unavailable') {
        // Or taking its agent out of the archive would start the task again.
        const metadata = { ...schedule.metadata }
        delete metadata.agentTrash
        jobScheduleService.updateTx(tx, schedule.id, { metadata })
      }
      if (!schedule.enabled || hasFinished(schedule)) return false
      jobs.updateJobScheduleTx(tx, schedule.id, { enabled: false })
      return true
    })
  })
  checkedEpoch = epoch

  const ids = paused.map((schedule) => schedule.id)
  for (const id of ids) jobs.syncJobScheduleTimerById(id)
  // Not only the runs of `paused`: a one-time task that has fired is not in there, and its run may still be going.
  for (const job of jobService.list({ type: AGENT_TASK_TYPE, status: [...ACTIVE_JOB_STATUSES] })) {
    jobs
      .cancel(job.id, ZHISHU_ACCOUNT_CHANGED_CANCEL_REASON)
      .catch((error) => logger.warn('Stopping a run of the previous account failed', { jobId: job.id, error }))
  }
  if (ids.length === 0) return ids
  agentTaskService.notifyReadModelChange(ids)
  logger.info('Another account signed in; paused the tasks of the previous one', { count: ids.length })
  const now = Date.now()
  // The usage category shows it while the app is in front, which it is right after a sign-in.
  void application.get('NotificationService').publish({
    eventKey: `zhishu:tasks-account-changed:${now}`,
    category: 'usage',
    kind: ZHISHU_TASKS_ACCOUNT_CHANGED_NOTIFICATION_KIND,
    createdAt: now,
    title: t('notification.zhishu.tasks_account_changed_title'),
    message: t('notification.zhishu.tasks_account_changed_message'),
    target: { kind: 'scheduled-task', taskId: ids[0] }
  })
  return ids
}

/** A one-time task that has run stays enabled, but never fires again. */
function hasFinished({ trigger, lastRun }: JobScheduleSnapshot): boolean {
  return trigger.kind === 'once' && lastRun !== null && Date.parse(lastRun) >= trigger.at
}

/** The outcome of a run that must not start, or null to go ahead. */
export async function skipZhishuRun(job: JobSnapshot | null): Promise<AgentTaskOutput | null> {
  const reasonCode = job && isNeedlessCatchUp(job) ? ZHISHU_CATCH_UP_SKIP_REASON : await accountSkipReason()
  if (!reasonCode) return null
  if (reasonCode === ZHISHU_SPEND_LIMIT_SKIP_REASON) notifyTaskSkippedOverLimit()
  if (job?.scheduleId) keepSkippedOneTimeTask(job.scheduleId)
  return { kind: 'skipped', result: `Skipped (${reasonCode})`, reasonCode }
}

/**
 * Why the account can't pay for a run now. Asks the site about the key first: one that was refused since the last
 * request would otherwise make the run fail, and count towards pausing the task.
 */
async function accountSkipReason(): Promise<ZhishuTaskSkipReason | null> {
  const status = await zhishuAccountService.verifyStatus().catch(() => zhishuAccountService.getStatus())
  if (!status.loggedIn) return ZHISHU_SIGNED_OUT_SKIP_REASON
  if (pauseTasksOfPreviousAccount() !== null) return ZHISHU_ACCOUNT_CHANGED_SKIP_REASON
  return status.spendLimitReached ? ZHISHU_SPEND_LIMIT_SKIP_REASON : null
}

/** Whether the user paused the task or ran it by hand while the run made up for a missed one was waiting. */
function isNeedlessCatchUp(job: JobSnapshot): boolean {
  if (job.metadata[CATCH_UP_KEY] !== true || !job.scheduleId) return false
  const schedule = jobScheduleService.getById(job.scheduleId)
  if (!schedule) return false
  return !schedule.enabled || (schedule.lastRun !== null && Date.parse(schedule.lastRun) >= Date.parse(job.createdAt))
}

/**
 * A one-time task has fired by now and would read as completed, with no way left to run it. Marked the way a one-time
 * task missed by an archived agent is, it is listed as missed and the user can still run it.
 */
function keepSkippedOneTimeTask(scheduleId: string): void {
  const jobs = application.get('JobManager')
  const kept = application.get('DbService').withWriteTx((tx) => {
    const schedule = jobScheduleService.getByIdTx(tx, scheduleId)
    if (!schedule || !hasFinished(schedule) || isMissedTask(schedule.metadata)) return false
    jobs.updateJobScheduleTx(tx, scheduleId, {
      enabled: false,
      metadata: { ...schedule.metadata, missed: { reason: 'agent_archived', at: Date.now() } }
    })
    return true
  })
  if (kept) jobs.syncJobScheduleTimerById(scheduleId)
}

/** Whether a missed schedule runs once more: due at a time of day, within the last day, and not due again soon. */
export function shouldCatchUp(
  schedule: Pick<JobScheduleSnapshot, 'trigger' | 'nextRun' | 'catchUpPolicy'>,
  now: number
): boolean {
  const { trigger, nextRun } = schedule
  // Any other policy means the job runtime makes the run up itself.
  if (trigger.kind !== 'cron' || nextRun === null || schedule.catchUpPolicy.kind !== 'skip-missed') return false
  const missedSince = Math.max(Date.parse(nextRun), now - DAY_MS)
  return (
    countFiresBetween(trigger, missedSince, now, 1) > 0 &&
    countFiresBetween(trigger, now - DAY_MS, now, MAX_RUNS_A_DAY + 1) <= MAX_RUNS_A_DAY &&
    countFiresBetween(trigger, now + 1, now + NEXT_RUN_SOON_MS, 1) === 0
  )
}

/** Makes up a run missed while the app was closed. Called at startup, before the task's next regular run is set. */
export function catchUpMissedTask(scheduleId: string): void {
  const schedule = catchUpAllowed ? jobScheduleService.getById(scheduleId) : null
  const now = Date.now()
  if (!schedule?.enabled || !shouldCatchUp(schedule, now)) return
  // One the last launch did not get to is still waiting, and stands for this one too.
  if (jobService.list({ scheduleId, status: [...ACTIVE_JOB_STATUSES], limit: 1 }).length > 0) return
  application
    .get('JobManager')
    .enqueue(AGENT_TASK_TYPE, schedule.jobInputTemplate as AgentTaskInput, {
      scheduleId,
      scheduledAt: now + CATCH_UP_DELAY_MS,
      metadata: { [CATCH_UP_KEY]: true }
    })
}

/** Tells the user that a task was paused after failing three times in a row; the task list alone does not say so. */
export function notifyZhishuTaskPaused(schedule: JobScheduleSnapshot, jobId: string): void {
  const name = schedule.name || schedule.id
  void application.get('NotificationService').publish(
    {
      eventKey: `zhishu:task-paused:${jobId}`,
      category: 'system',
      kind: ZHISHU_TASK_PAUSED_NOTIFICATION_KIND,
      createdAt: Date.now(),
      title: t('notification.zhishu.task_paused_title'),
      message: t('notification.zhishu.task_paused_message', { name }),
      // The result makes it show while the app is in front too.
      target: {
        kind: 'scheduled-task',
        taskId: schedule.id,
        result: { source: 'scheduled-task', status: 'interrupted', name }
      }
    },
    { source: 'assistant' }
  )
}
