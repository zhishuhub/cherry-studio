import process from 'node:process'

import { app, webContents } from 'electron'

export const MEMORY_SAMPLE_INTERVAL_MS = 60_000
const RECENT_SAMPLES = 10
const SAMPLES_PER_HOUR = 60
const MAX_HOURS = 48

interface Trail {
  pid: number
  count: number
  /** The first figure of every hour, then the last ones minute by minute. In MB. */
  hourly: number[]
  recent: number[]
}

/**
 * How much memory each window used, for the crash report of a window that ran out of it: a climb over hours is a leak,
 * a jump within minutes is too much sent at once, and a small window on a full computer is neither.
 */
export class ZhishuMemoryTrail {
  private readonly trails = new Map<number, Trail>()

  sample(): void {
    const usage = readProcessMemory()
    const open = new Set<number>()
    for (const contents of webContents.getAllWebContents()) {
      if (contents.isDestroyed()) continue
      const pid = contents.getOSProcessId()
      const used = usage.get(pid)
      if (used === undefined) continue
      open.add(contents.id)
      const known = this.trails.get(contents.id)
      // A reloaded window starts over in a new process.
      const trail = known?.pid === pid ? known : { pid, count: 0, hourly: [], recent: [] }
      if (trail.count % SAMPLES_PER_HOUR === 0) trail.hourly = [...trail.hourly, used].slice(-MAX_HOURS)
      trail.recent = [...trail.recent, used].slice(-RECENT_SAMPLES)
      trail.count++
      this.trails.set(contents.id, trail)
    }
    for (const id of this.trails.keys()) if (!open.has(id)) this.trails.delete(id)
  }

  /** Lines for the crash report of the window `webContentsId`, whose process is already gone. */
  describe(webContentsId: number): string[] {
    const trail = this.trails.get(webContentsId)
    const window = trail
      ? [
          `窗口开了 ${trail.count} 分钟`,
          `窗口内存（每小时，MB）：${trail.hourly.join(' ')}`,
          `窗口内存（崩溃前每分钟，MB）：${trail.recent.join(' ')}`
        ]
      : []
    const usage = readProcessMemory()
    const main = usage.get(process.pid) ?? 0
    const others = [...usage.values()].reduce((sum, used) => sum + used, -main)
    const { free, swapFree } = process.getSystemMemoryInfo()
    return [
      ...window,
      `主进程 ${main} MB，其余进程合计 ${others} MB`,
      // What Windows can still hand out, paging file included; macOS has no such figure.
      `电脑空闲内存 ${toMegabytes(free)} MB${swapFree ? `，还能申请 ${toMegabytes(swapFree)} MB` : ''}`
    ]
  }
}

function readProcessMemory(): Map<number, number> {
  return new Map(
    app
      .getAppMetrics()
      // Only Windows tells the private part, which is what runs out there.
      .map(({ pid, memory }) => [pid, toMegabytes(memory.privateBytes ?? memory.workingSetSize)])
  )
}

function toMegabytes(kilobytes: number): number {
  return Math.round(kilobytes / 1024)
}
