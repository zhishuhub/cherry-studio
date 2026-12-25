// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import { answerBackupReminder, isBackupReminderDue, readBackupReminder } from '../zhishuBackupAsk'

const DAY = 24 * 60 * 60 * 1000
const START = Date.UTC(2026, 11, 1)
const due = (now: number) => isBackupReminderDue(readBackupReminder(now), now)

describe('backup reminder', () => {
  beforeEach(() => localStorage.clear())

  it('asks after three days, once more a month after "later", then never again', () => {
    expect(due(START)).toBe(false)
    expect(due(START + 3 * DAY - 1)).toBe(false)
    expect(due(START + 3 * DAY)).toBe(true)

    answerBackupReminder(false, START + 4 * DAY)
    expect(due(START + 33 * DAY)).toBe(false)
    expect(due(START + 34 * DAY)).toBe(true)

    answerBackupReminder(false, START + 34 * DAY)
    expect(due(START + 1000 * DAY)).toBe(false)
  })

  it('never asks again once the backup was turned on from here', () => {
    readBackupReminder(START)
    answerBackupReminder(true, START + 3 * DAY)
    expect(due(START + 1000 * DAY)).toBe(false)
  })

  it('starts the three days again after an unreadable or future record', () => {
    localStorage.setItem('zhishu.backup.reminder', '{')
    expect(due(START)).toBe(false)
    expect(due(START + 3 * DAY)).toBe(true)

    localStorage.clear()
    readBackupReminder(START + 9000 * DAY)
    expect(due(START)).toBe(false)
    expect(due(START + 3 * DAY)).toBe(true)
  })
})
