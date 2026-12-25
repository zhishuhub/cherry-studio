const STORAGE_KEY = 'zhishu.backup.reminder'
const DAY_MS = 24 * 60 * 60 * 1000
const FIRST_ASK_AFTER_MS = 3 * DAY_MS
const ASK_AGAIN_AFTER_MS = 30 * DAY_MS
const MAX_ASKS = 2

export type BackupReminderRecord = {
  /** When this computer first ran a version with the reminder. */
  firstOpenedAt: number
  /** How often the user has answered "later"; `MAX_ASKS` once the backup was turned on from here. */
  answers: number
  answeredAt: number
}

/** The reminder comes up once there is something worth keeping, and once more a month later; then never again. */
export function isBackupReminderDue(record: BackupReminderRecord, now: number): boolean {
  const { firstOpenedAt, answers, answeredAt } = record
  if (answers >= MAX_ASKS) return false
  return answers === 0 ? now - firstOpenedAt >= FIRST_ASK_AFTER_MS : now - answeredAt >= ASK_AGAIN_AFTER_MS
}

/** What is remembered on this computer; the three days start the first time this is read. */
export function readBackupReminder(now = Date.now()): BackupReminderRecord {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<BackupReminderRecord> | null
    // A time ahead of the clock came from a clock that was wrong back then.
    if (saved && typeof saved.firstOpenedAt === 'number' && saved.firstOpenedAt <= now) {
      return { firstOpenedAt: saved.firstOpenedAt, answers: saved.answers ?? 0, answeredAt: saved.answeredAt ?? 0 }
    }
  } catch {
    // Unreadable: the three days start again.
  }
  const fresh = { firstOpenedAt: now, answers: 0, answeredAt: 0 }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh))
  return fresh
}

/** "Later" asks once more in a month. Once turned on, switching it off again is the user's choice: never ask again. */
export function answerBackupReminder(turnedOn: boolean, now = Date.now()): void {
  const record = readBackupReminder(now)
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ ...record, answers: turnedOn ? MAX_ASKS : record.answers + 1, answeredAt: now })
  )
}
