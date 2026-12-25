import type { Dir, Stats } from 'node:fs'
import { lstat, opendir } from 'node:fs/promises'
import path from 'node:path'

import { application } from '@application'
import { agentSessionService } from '@data/services/AgentSessionService'
import { isPathWithinAllowedRoots } from '@main/ai/toolApproval/pathContainment'
import { isSameOrInside } from '@main/utils/file'
import { getSessionWorkingDirectory } from '@shared/data/api/schemas/agentSessions'

/** What people ask an agent to make; scripts and source files only show where its edits are reviewed. */
const RESULT_EXTENSIONS: ReadonlySet<string> = new Set([
  '.xlsx',
  '.xls',
  '.csv',
  '.docx',
  '.doc',
  '.pptx',
  '.ppt',
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.mp4',
  '.mp3',
  '.wav',
  '.html',
  '.zip'
])
/** Text an agent writes itself. A coding tool's answer already sums that up, so it is only added on request. */
const TEXT_EXTENSIONS: ReadonlySet<string> = new Set(['.md', '.txt', '.svg'])
/** Compared in lower case; names starting with a dot are skipped as well. */
const SKIPPED_DIRECTORIES: ReadonlySet<string> = new Set([
  'node_modules',
  'venv',
  'site-packages',
  '__pycache__',
  '$recycle.bin',
  'system volume information'
])
const MAX_DEPTH = 4
const MAX_ENTRIES = 3000
const MAX_FILES = 20
/** A slow network drive must not keep the scan going. */
const BUDGET_MS = 3000

/** When the agent worked on one turn: Unix milliseconds, both ends included. */
interface WorkPeriod {
  since: number
  until: number
}

interface ChangedFilesQuery {
  periods: readonly WorkPeriod[]
  includeText?: boolean
  maxDepth?: number
}

/** Files in the session's folder that changed while the agent worked, on one turn or on several, newest first. */
export async function listZhishuTaskFiles({
  sessionId,
  periods,
  includeText
}: {
  sessionId: string
  periods: readonly WorkPeriod[]
  includeText?: boolean
}): Promise<string[]> {
  const folder = path.resolve(getSessionWorkingDirectory(agentSessionService.getById(sessionId)))
  // A whole drive, the home folder and any folder around it are only looked at on top: going deeper reads
  // other apps' folders, and macOS then asks the user for access to their photos.
  const isWide = folder === path.parse(folder).root || isSameOrInside(application.getPath('sys.home'), folder)
  return findChangedFiles(folder, { periods, includeText, maxDepth: isWide ? 0 : MAX_DEPTH })
}

/**
 * Whether a write to `target` lands in `folder` once links on the way are followed, by the same check that decides
 * whether the write needs an approval at all. Anything doubtful counts as outside.
 */
export function isInTaskFolder(target: string, folder: string): Promise<boolean> {
  return isPathWithinAllowedRoots({
    // The built-in agent's file tools drop a leading "@".
    targetPath: target.replace(/^@/, ''),
    basePath: folder,
    requiredRoots: [folder],
    allowMissingTarget: true,
    allowMissingRoots: true
  })
}

/** Looks breadth-first, so the limits cut off the deepest folders. Links are never followed out of `folder`. */
export async function findChangedFiles(
  folder: string,
  { periods, includeText = false, maxDepth = MAX_DEPTH }: ChangedFilesQuery
): Promise<string[]> {
  const deadline = Date.now() + BUDGET_MS
  const directories = [{ directory: folder, depth: 0 }]
  const found: { file: string; changedAt: number }[] = []
  let entries = 0

  for (const { directory, depth } of directories) {
    if (entries >= MAX_ENTRIES || Date.now() >= deadline) break
    let handle: Dir
    try {
      handle = await opendir(directory)
    } catch {
      continue // Gone or not readable: the other folders still count.
    }
    try {
      // Leaving the loop closes the handle.
      for await (const entry of handle) {
        entries += 1
        if (entries > MAX_ENTRIES || Date.now() >= deadline) break
        // Hidden files, and the lock files Office keeps next to an open document.
        if (entry.name.startsWith('.') || entry.name.startsWith('~$')) continue
        const target = path.join(directory, entry.name)
        const extension = path.extname(entry.name).toLowerCase()
        const isResult = RESULT_EXTENSIONS.has(extension) || (includeText && TEXT_EXTENSIONS.has(extension))
        // Windows lists OneDrive files and folders as links, so a link is only believed after `lstat`.
        if (!isResult && !entry.isDirectory() && !entry.isSymbolicLink()) continue
        const stats = await lstat(target).catch(() => undefined)
        if (!stats || stats.isSymbolicLink()) continue
        if (stats.isDirectory()) {
          if (depth < maxDepth && !SKIPPED_DIRECTORIES.has(entry.name.toLowerCase())) {
            directories.push({ directory: target, depth: depth + 1 })
          }
          continue
        }
        if (!isResult || !stats.isFile()) continue
        const changedAt = changedWithin(stats, periods)
        if (changedAt !== undefined) found.push({ file: target, changedAt })
      }
    } catch {
      // The listing broke off half-way: keep what was found so far.
    }
  }

  return found
    .sort((a, b) => b.changedAt - a.changedAt)
    .slice(0, MAX_FILES)
    .map(({ file }) => file)
}

/** A copied or unpacked file keeps its old modification time, so its creation time counts too. */
function changedWithin(stats: Stats, periods: readonly WorkPeriod[]): number | undefined {
  const times = [stats.mtimeMs, stats.birthtimeMs].filter((time) =>
    periods.some(({ since, until }) => time >= since && time <= until)
  )
  return times.length > 0 ? Math.max(...times) : undefined
}
