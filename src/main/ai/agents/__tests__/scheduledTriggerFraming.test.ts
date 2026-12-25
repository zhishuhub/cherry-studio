import { afterEach, describe, expect, it, vi } from 'vitest'

import { frameScheduledTrigger } from '../scheduledTriggerFraming'

describe('frameScheduledTrigger', () => {
  afterEach(() => vi.unstubAllGlobals())

  // Such a run otherwise reports as done, and the user never learns which steps are missing.
  it('asks a Zhishu run to report the steps nobody could approve, in the upstream build it does not', () => {
    expect(frameScheduledTrigger({ instruction: 'Tidy the folder' })).not.toContain('nobody could approve')
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    const lines = frameScheduledTrigger({ instruction: 'Tidy the folder' }).split('\n')
    expect(lines.at(-2)).toContain('list each blocked step in "report"')
    expect(lines.at(-1)).toBe('Write nothing outside the JSON object.')
  })

  it('frames a regular task as a scheduler trigger, not a user message', () => {
    const text = frameScheduledTrigger({ taskName: 'Water', instruction: '  Remind me to drink water  ' })

    expect(text).toContain('[System: Scheduled task trigger]')
    expect(text).toContain('The user is NOT sending you a new message')
    expect(text).toContain('Task name: Water')
    expect(text).toContain('"Remind me to drink water"')
    expect(text).toContain('only a JSON object with two fields')
    expect(text).toContain('"summary"')
    expect(text).toContain('"report"')
  })

  // An off-schedule run framed as the scheduled time made the Agent write "it is now 7:30" at 4 a.m.
  it.each([
    ['manual', 'started this run manually'],
    ['catch-up', 'This run starts late']
  ] as const)('tells a %s run that it is not the scheduled time', (trigger, expected) => {
    const text = frameScheduledTrigger({ taskName: 'Vitamins', instruction: 'Remind me to take vitamins', trigger })

    expect(text).toContain(expected)
    expect(text).not.toContain('Now is the scheduled time')
  })

  it('tells a scheduled run that now is the scheduled time', () => {
    expect(frameScheduledTrigger({ instruction: 'Remind me' })).toContain('Now is the scheduled time')
    expect(frameScheduledTrigger({ instruction: 'Remind me', trigger: 'schedule' })).toContain(
      'Now is the scheduled time'
    )
  })

  it('omits the task name line when no name is set', () => {
    const text = frameScheduledTrigger({ taskName: null, instruction: 'Check PRs' })

    expect(text).not.toContain('Task name:')
    expect(text).toContain('"Check PRs"')
  })
})
