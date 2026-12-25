import { setupTestDatabase } from '@test-helpers/db'
import { MockApplicationUtils, mockNotificationService } from '@test-mocks/main/application'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Set before the modules load: the raised run limit is read once, on import.
const account = vi.hoisted(() => {
  Object.assign(globalThis, { __ZHISHU_MANAGED__: true })
  return { getStatus: vi.fn(), getRelayAccess: vi.fn(), verifyStatus: vi.fn() }
})
vi.mock('@main/services/zhishu/ZhishuAccountService', () => ({ zhishuAccountService: account }))
vi.mock('../runAgentTask', () => ({
  runAgentTask: vi.fn(async () => ({ kind: 'executed', result: '', summary: null }))
}))

import { appStateTable } from '@data/db/schemas/appState'
import { type InsertJobRow, jobTable } from '@data/db/schemas/job'
import type { DbOrTx } from '@data/db/types'
import { agentTaskService, taskPauseReason } from '@data/services/AgentTaskService'
import { jobScheduleService } from '@data/services/JobScheduleService'
import type { JobContext, JobSettledEvent } from '@main/core/job/types'
import { bumpZhishuAccountEpoch } from '@main/services/zhishu/zhishuAccountEpoch'
import type { Trigger, UpdateJobScheduleDto } from '@shared/data/api/schemas/jobs'
import {
  ZHISHU_ACCOUNT_CHANGED_CANCEL_REASON,
  ZHISHU_ACCOUNT_CHANGED_SKIP_REASON,
  ZHISHU_CATCH_UP_SKIP_REASON,
  ZHISHU_SIGNED_OUT_SKIP_REASON,
  ZHISHU_SPEND_LIMIT_SKIP_REASON,
  ZHISHU_TASK_PAUSED_NOTIFICATION_KIND,
  ZHISHU_TASKS_ACCOUNT_CHANGED_NOTIFICATION_KIND,
  ZHISHU_TASKS_SPEND_LIMIT_NOTIFICATION_KIND
} from '@shared/data/presets/zhishuTasks'

import { agentTaskJobHandler } from '../agentTaskJobHandler'
import { type AgentTaskInput, runAgentTask } from '../runAgentTask'
import { pauseTasksOfPreviousAccount, prepareZhishuAgentTasks, shouldCatchUp } from '../zhishuAgentTasks'

const NINE_DAILY = { kind: 'cron', expr: '0 9 * * *', timezone: 'Asia/Shanghai' } satisfies Trigger
/** 10:30 on a Thursday in Shanghai. */
const NOW = Date.parse('2026-12-24T02:30:00Z')

describe('Zhishu scheduled tasks', () => {
  const dbh = setupTestDatabase()
  const jobs = {
    updateJobScheduleTx: (tx: DbOrTx, id: string, patch: UpdateJobScheduleDto) =>
      jobScheduleService.updateTx(tx, id, patch),
    syncJobScheduleTimerById: vi.fn(),
    cancel: vi.fn(async () => ({ outcome: 'cancelled' as const })),
    enqueue: vi.fn()
  }

  const signIn = (
    userName: string,
    { loggedIn = true, key = `key of ${userName}`, spendLimitReached = false } = {}
  ) => {
    const status = { managed: true, loggedIn, site: 'https://site.test', siteKnown: true, userName, spendLimitReached }
    account.getStatus.mockReturnValue(status)
    account.verifyStatus.mockResolvedValue(status)
    account.getRelayAccess.mockReturnValue(loggedIn ? { apiHost: 'https://api.site.test', apiKey: key } : null)
    bumpZhishuAccountEpoch()
  }
  const signOut = (userName: string) => signIn(userName, { loggedIn: false })
  const addTask = (name: string, options: { timeoutMinutes?: number; enabled?: boolean; trigger?: Trigger } = {}) =>
    jobScheduleService.create({
      type: 'agent.task',
      name,
      trigger: options.trigger ?? NINE_DAILY,
      jobInputTemplate: { agentId: 'a1', prompt: 'Brief me', timeoutMinutes: options.timeoutMinutes ?? 30 },
      catchUpPolicy: { kind: 'skip-missed' },
      enabled: options.enabled ?? true
    }).id
  /** A one-time task whose moment has just come. */
  const addFiredOnce = () => {
    const id = addTask('Remind me', { trigger: { kind: 'once', at: NOW } })
    jobScheduleService.markFired(id, NOW, null)
    return id
  }
  const addJob = (
    id: string,
    scheduleId: string,
    status: 'delayed' | 'running' | 'failed',
    values: Partial<InsertJobRow> = {}
  ) =>
    dbh.db
      .insert(jobTable)
      .values({
        id,
        type: 'agent.task',
        scheduleId,
        queue: 'agent:a1',
        status,
        scheduledAt: NOW,
        input: { agentId: 'a1' },
        ...values
      })
      .run()
  const noticeKinds = () => mockNotificationService.publish.mock.calls.map(([record]) => record.kind)

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW })
    vi.clearAllMocks()
    MockApplicationUtils.setService('JobManager', jobs)
    MockApplicationUtils.setService('AgentJobsService', { releaseRunSession: vi.fn() })
    vi.spyOn(agentTaskService, 'notifyRunChange').mockImplementation(() => {})
    vi.spyOn(agentTaskService, 'notifyReadModelChange').mockImplementation(() => {})
    signIn('Alice')
  })

  afterEach(() => {
    MockApplicationUtils.resetServices()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('gives tasks with the old two-minute limit more time once, and leaves later choices alone', () => {
    const id = addTask('Brief', { timeoutMinutes: 2 })
    const chosen = addTask('Quick', { timeoutMinutes: 5 })
    const timeoutOf = (task: string) =>
      (jobScheduleService.getById(task)?.jobInputTemplate as AgentTaskInput).timeoutMinutes

    prepareZhishuAgentTasks()
    expect([timeoutOf(id), timeoutOf(chosen)]).toEqual([30, 5])

    jobScheduleService.update(id, { jobInputTemplate: { agentId: 'a1', prompt: 'Brief me', timeoutMinutes: 2 } })
    prepareZhishuAgentTasks()
    expect(timeoutOf(id)).toBe(2)
  })

  describe('when another account signs in', () => {
    it('pauses the running tasks of the previous one and says so once', () => {
      const active = addTask('Brief')
      addTask('Off already', { enabled: false })
      addJob('waiting', active, 'delayed')
      expect(pauseTasksOfPreviousAccount()).toBeNull()
      expect(jobScheduleService.getById(active)?.enabled).toBe(true)

      signIn('Bob')
      expect(pauseTasksOfPreviousAccount()).toEqual([active])
      expect(jobScheduleService.getById(active)?.enabled).toBe(false)
      expect(jobs.syncJobScheduleTimerById).toHaveBeenCalledWith(active)
      expect(jobs.cancel).toHaveBeenCalledWith('waiting', ZHISHU_ACCOUNT_CHANGED_CANCEL_REASON)

      const own = addTask('Set up by Bob')
      signIn('Bob')
      expect(pauseTasksOfPreviousAccount()).toBeNull()
      expect(jobScheduleService.getById(own)?.enabled).toBe(true)
      expect(noticeKinds()).toEqual([ZHISHU_TASKS_ACCOUNT_CHANGED_NOTIFICATION_KIND])
    })

    // Such a task has fired and is not paused with the others, but its run would go on spending.
    it('stops the run of a one-time task that is still going', () => {
      pauseTasksOfPreviousAccount()
      addJob('going', addFiredOnce(), 'running')
      signIn('Bob')
      expect(pauseTasksOfPreviousAccount()).toEqual([])
      expect(jobs.cancel).toHaveBeenCalledWith('going', ZHISHU_ACCOUNT_CHANGED_CANCEL_REASON)
    })

    it.each([
      ['signs in again', 'Alice', 'key of Alice'],
      ['comes back under a new display name', 'Alice W.', 'key of Alice'],
      ['gets a new key after deleting the old one on the site', 'Alice', 'a new key']
    ])('leaves the tasks alone when the same account %s', (_, userName, key) => {
      const id = addTask('Brief')
      pauseTasksOfPreviousAccount()
      signOut('Alice')
      pauseTasksOfPreviousAccount()
      signIn(userName, { key })
      expect(pauseTasksOfPreviousAccount()).toBeNull()
      expect(jobScheduleService.getById(id)?.enabled).toBe(true)
    })

    it('knows whose tasks they were when the update was installed while signed out', () => {
      const id = addTask('Brief')
      signOut('Alice')
      prepareZhishuAgentTasks()
      signIn('Bob')
      expect(pauseTasksOfPreviousAccount()).toEqual([id])
    })

    it('keeps a task of an archived agent paused when the agent is restored', () => {
      const id = addTask('Brief', { enabled: false })
      jobScheduleService.update(id, { metadata: { agentTrash: { resumeOnRestore: true } } })
      pauseTasksOfPreviousAccount()
      signIn('Bob')
      pauseTasksOfPreviousAccount()
      expect(jobScheduleService.getById(id)?.metadata).toEqual({})
      expect(noticeKinds()).toEqual([])
    })
  })

  describe('a run that comes due', () => {
    const run = (scheduleId: string, metadata: Record<string, unknown> = {}) => {
      addJob('run', scheduleId, 'running', { metadata })
      return agentTaskJobHandler.execute({ jobId: 'run' } as JobContext<AgentTaskInput>)
    }

    it('is skipped while nobody is signed in', async () => {
      const id = addTask('Brief')
      signOut('Alice')
      await expect(run(id)).resolves.toMatchObject({ kind: 'skipped', reasonCode: ZHISHU_SIGNED_OUT_SKIP_REASON })
      expect(runAgentTask).not.toHaveBeenCalled()
      expect(noticeKinds()).toEqual([])
    })

    it('is skipped when it was set up on another account', async () => {
      const id = addTask('Brief')
      pauseTasksOfPreviousAccount()
      signIn('Bob')
      await expect(run(id)).resolves.toMatchObject({ kind: 'skipped', reasonCode: ZHISHU_ACCOUNT_CHANGED_SKIP_REASON })
      expect(runAgentTask).not.toHaveBeenCalled()
    })

    // The notification store ignores a second record with the same key, so one key a day is one notice a day.
    it('is skipped while the spending limit is used up, and the user hears about it once that day', async () => {
      const id = addTask('Brief')
      signIn('Alice', { spendLimitReached: true })
      await expect(run(id)).resolves.toMatchObject({ kind: 'skipped', reasonCode: ZHISHU_SPEND_LIMIT_SKIP_REASON })
      expect(runAgentTask).not.toHaveBeenCalled()
      expect(mockNotificationService.publish).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          eventKey: 'zhishu:tasks-spend-limit:2026-12-24',
          kind: ZHISHU_TASKS_SPEND_LIMIT_NOTIFICATION_KIND
        })
      )
    })

    // It never fires again, and a completed task has no button to run it.
    it('stays runnable by hand when it was the only run of a one-time task', async () => {
      const id = addFiredOnce()
      signOut('Alice')
      await expect(run(id)).resolves.toMatchObject({ kind: 'skipped' })
      expect(taskPauseReason(jobScheduleService.getById(id)!)).toBe('missed')
    })

    it.each([
      ['the user paused the task', (id: string) => void jobScheduleService.setEnabled(id, false)],
      ['the user ran it by hand', (id: string) => jobScheduleService.setLastRun(id, NOW + 60_000)]
    ])('is not made up any more after %s meanwhile', async (_, meanwhile) => {
      const id = addTask('Brief')
      meanwhile(id)
      await expect(run(id, { zhishuCatchUp: true })).resolves.toMatchObject({
        kind: 'skipped',
        reasonCode: ZHISHU_CATCH_UP_SKIP_REASON
      })
      expect(runAgentTask).not.toHaveBeenCalled()
    })

    it('runs for the signed-in account', async () => {
      await expect(run(addTask('Brief'))).resolves.toMatchObject({ kind: 'executed' })
    })
  })

  it('tells the user when three failures in a row pause a task, but not about one that is paused already', async () => {
    const id = addTask('Brief')
    for (const [index, job] of ['j1', 'j2', 'j3'].entries()) addJob(job, id, 'failed', { finishedAt: NOW + index })
    const settle = () =>
      agentTaskJobHandler.onSettled?.({
        jobId: 'j3',
        scheduleId: id,
        status: 'failed'
      } as JobSettledEvent<AgentTaskInput>)

    await settle()
    await settle()

    expect(jobScheduleService.getById(id)?.enabled).toBe(false)
    expect(noticeKinds()).toEqual([ZHISHU_TASK_PAUSED_NOTIFICATION_KIND])
  })

  describe('a run missed while the app was closed', () => {
    const missed = async (scheduleId: string) => {
      jobScheduleService.setNextRun(scheduleId, Date.parse('2026-12-24T01:00:00Z'))
      await agentTaskJobHandler.onMissed?.({ scheduleId, type: 'agent.task', missedCount: 1, lastFireAt: null })
    }

    it('is made up once a little after the start, but not on the first start after the update', async () => {
      const id = addTask('Brief')
      prepareZhishuAgentTasks()
      await missed(id)
      expect(jobs.enqueue).not.toHaveBeenCalled()

      prepareZhishuAgentTasks()
      await missed(id)
      expect(jobs.enqueue).toHaveBeenCalledExactlyOnceWith(
        'agent.task',
        expect.objectContaining({ agentId: 'a1', prompt: 'Brief me' }),
        { scheduleId: id, scheduledAt: NOW + 120_000, metadata: { zhishuCatchUp: true } }
      )
    })

    it('waits for the one the last launch did not get to', async () => {
      const id = addTask('Brief')
      dbh.db.insert(appStateTable).values({ key: 'zhishu:agent-tasks-upgraded', value: true }).run()
      prepareZhishuAgentTasks()
      addJob('left-over', id, 'delayed')
      await missed(id)
      expect(jobs.enqueue).not.toHaveBeenCalled()
    })
  })

  it.each<[string, Trigger, string, boolean]>([
    ['a daily one from this morning', NINE_DAILY, '2026-12-24T01:00:00Z', true],
    ['a daily one after five days off, for this morning', NINE_DAILY, '2026-12-19T01:00:00Z', true],
    ['a weekly one from three days ago', { ...NINE_DAILY, expr: '0 9 * * 1' }, '2026-12-21T01:00:00Z', false],
    ['one due again within the hour', { ...NINE_DAILY, expr: '0 11 * * *' }, '2026-12-23T03:00:00Z', false],
    ['an hourly one', { ...NINE_DAILY, expr: '0 * * * *' }, '2026-12-24T01:00:00Z', false],
    ['one that runs every few hours', { kind: 'interval', ms: 10_800_000 }, '2026-12-24T01:00:00Z', false]
  ])('decides whether to make up %s', (_, trigger, nextRun, expected) => {
    expect(shouldCatchUp({ trigger, nextRun, catchUpPolicy: { kind: 'skip-missed' } }, NOW)).toBe(expected)
  })
})
