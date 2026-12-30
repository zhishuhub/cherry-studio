import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import process from 'node:process'

import { app, type RenderProcessGoneDetails, type WebContents } from 'electron'

import { application } from '@application'
import { loggerService } from '@logger'
import { BaseService, Conditional, Injectable, Phase, ServicePhase, when } from '@main/core/lifecycle'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import { isCancellation } from '@shared/utils/errorReporting'

import { zhishuAccountService, type ZhishuErrorReport } from './ZhishuAccountService'
import { MEMORY_SAMPLE_INTERVAL_MS, ZhishuMemoryTrail } from './zhishuMemoryTrail'

const logger = loggerService.withContext('ZhishuErrorReportService')
// A crash loop must not flood the site: one report per distinct error, a handful per run.
const MAX_REPORTS_PER_RUN = 10
// The site takes 20 reports an hour from one user, crashes included.
const MAX_PAINTING_REPORTS_PER_HOUR = 10
const HOUR_MS = 3_600_000
const PENDING_FILE = 'zhishu-pending-error.json'
const PENDING_SEND_DELAY_MS = 30_000

/**
 * Zhishu Workbench: crashes and uncaught errors go to the site, where the admin sees them per app. A main-process
 * exception is also written to disk first and the file sent on the next start, in case the app went down before
 * the request finished.
 */
@Injectable('ZhishuErrorReportService')
@ServicePhase(Phase.WhenReady)
@Conditional(when(() => isZhishuManaged(), 'Zhishu Workbench only'))
export class ZhishuErrorReportService extends BaseService {
  private readonly reported = new Set<string>()
  private readonly memory = new ZhishuMemoryTrail()
  private paintingReportTimes: number[] = []

  protected onReady(): void {
    // Packaged builds only, like the crash telemetry: a dev build keeps Node's own handling of these.
    if (!app.isPackaged) return
    const onCrash = (error: Error) => {
      const report = { kind: 'main_crash', ...describe(error) }
      this.savePending(report)
      this.report(report, () => this.clearPending())
    }
    const onRejection = (reason: unknown) => {
      // Stopping an answer aborts its requests; nothing failed, and it must not use up the reports of a run.
      if (isCancellation(reason)) return
      this.report({ kind: 'main_unhandled_rejection', ...describe(reason) })
    }
    const onRendererGone = (_event: unknown, webContents: WebContents, details: RenderProcessGoneDetails) => {
      if (details.reason === 'clean-exit' || details.reason === 'killed') return
      this.report({
        kind: 'renderer_crash',
        message: `${details.reason} (exit code ${details.exitCode})`,
        detail: [webContents.getURL(), ...this.describeMemory(webContents.id)].join('\n')
      })
    }
    process.on('uncaughtExceptionMonitor', onCrash)
    process.on('unhandledRejection', onRejection)
    app.on('render-process-gone', onRendererGone)
    this.registerDisposable(() => {
      process.off('uncaughtExceptionMonitor', onCrash)
      process.off('unhandledRejection', onRejection)
      app.off('render-process-gone', onRendererGone)
    })
    this.registerInterval(() => this.memory.sample(), MEMORY_SAMPLE_INTERVAL_MS)
    const timer = setTimeout(() => this.sendPending(), PENDING_SEND_DELAY_MS)
    this.registerDisposable(() => clearTimeout(timer))
  }

  /** Also the target of the renderer's uncaught errors (`zhishu.report_error`). */
  report(report: ZhishuErrorReport, onSent?: () => void): void {
    // A dev run signed in to the real site must not file its hot-reload errors there.
    if (!app.isPackaged) return
    const key = `${report.kind}:${report.message}`
    if (this.reported.has(key) || this.reported.size >= MAX_REPORTS_PER_RUN) return
    this.reported.add(key)
    void zhishuAccountService.reportError(report).then(
      (sent) => {
        if (sent) {
          onSent?.()
          return
        }
        // Signed out, so nothing was sent: the same error may be reported after the sign-in.
        this.reported.delete(key)
      },
      (error: unknown) => logger.warn('Reporting an error to the Zhishu site failed', error as Error)
    )
  }

  /**
   * A painting that failed. Each one is a try the user made, so a repeat is sent as well (the admin looks for its
   * time), but only so many an hour that the site still has room for a crash.
   */
  reportPaintingFailure(report: Omit<ZhishuErrorReport, 'kind'>): void {
    if (!app.isPackaged) return
    const now = Date.now()
    this.paintingReportTimes = this.paintingReportTimes.filter((time) => now - time < HOUR_MS)
    if (this.paintingReportTimes.length >= MAX_PAINTING_REPORTS_PER_HOUR) return
    this.paintingReportTimes.push(now)
    void zhishuAccountService
      .reportError({ kind: 'painting_failed', ...report })
      .catch((error: unknown) => logger.warn('Reporting a failed painting to the Zhishu site failed', error as Error))
  }

  /** The crash itself is reported also when the figures cannot be read. */
  private describeMemory(webContentsId: number): string[] {
    try {
      return this.memory.describe(webContentsId)
    } catch (error) {
      logger.warn('Reading the memory use for a crash report failed', error as Error)
      return []
    }
  }

  private savePending(report: ZhishuErrorReport): void {
    try {
      writeFileSync(application.getPath('app.userdata', PENDING_FILE), JSON.stringify(report))
    } catch (error) {
      logger.warn('Saving the crash report failed', error as Error)
    }
  }

  private clearPending(): void {
    try {
      rmSync(application.getPath('app.userdata', PENDING_FILE), { force: true })
    } catch (error) {
      logger.warn('Removing the sent crash report failed', error as Error)
    }
  }

  /** A crash whose report did not get through last time; kept until the site takes it. Skips the per-run cap. */
  private sendPending(): void {
    if (!zhishuAccountService.getStatus().loggedIn) return
    let text: string
    try {
      text = readFileSync(application.getPath('app.userdata', PENDING_FILE), 'utf8')
    } catch {
      return
    }
    let report: ZhishuErrorReport
    try {
      report = JSON.parse(text) as ZhishuErrorReport
    } catch {
      this.clearPending()
      return
    }
    void zhishuAccountService.reportError(report).then(
      (sent) => {
        if (sent) this.clearPending()
      },
      (error: unknown) => logger.warn('Sending the saved crash report failed', error as Error)
    )
  }
}

function describe(reason: unknown): { message: string; detail: string } {
  if (reason instanceof Error) return { message: reason.message || reason.name, detail: reason.stack ?? '' }
  return { message: String(reason), detail: '' }
}
