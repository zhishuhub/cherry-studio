import { describe, expect, it } from 'vitest'

import type { CherryMessagePart, CherryUIMessage } from '@shared/data/types/message'

import { findZhishuTaskTurn, findZhishuWorkPeriods, mergeZhishuTaskFiles } from '../zhishuTaskTurn'

const at = (seconds: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, seconds)).toISOString()

const user = (id: string, seconds: number): CherryUIMessage => ({
  id,
  role: 'user',
  parts: [],
  metadata: { createdAt: at(seconds), status: 'success' }
})
const reply = (id: string, from: number, to: number, metadata: CherryUIMessage['metadata'] = {}): CherryUIMessage => ({
  id,
  role: 'assistant',
  parts: [],
  metadata: { createdAt: at(from), updatedAt: at(to), status: 'success', ...metadata }
})
const report = (toolCallId: string, path: string) =>
  ({
    type: 'tool-report_artifacts',
    toolCallId,
    state: 'output-available',
    input: { artifacts: [{ path }] },
    output: 'ok'
  }) as unknown as CherryMessagePart

describe('findZhishuTaskTurn', () => {
  it('spans every reply since the last question, background follow-ups included', () => {
    const turn = findZhishuTaskTurn({
      messages: [user('q1', 0), reply('a1', 1, 5), user('q2', 60), reply('a2', 61, 70), reply('a3', 80, 90)],
      rows: { a1: [report('c1', 'old.xlsx')], a2: [report('c2', 'out/报价单.xlsx')], a3: [] },
      anchorId: 'a3'
    })

    expect(turn?.reported.map(({ path }) => path)).toEqual(['out/报价单.xlsx'])
    expect([...turn!.reportedCallIds]).toEqual(['c2'])
    expect(turn?.period).toEqual({ since: Date.parse(at(61)) - 2000, until: Date.parse(at(90)) + 5000 })
  })

  it('goes by the measured end of the reply, not by a later update of its row', () => {
    const runtimeTiming = { startedAt: Date.parse(at(1)), completedAt: Date.parse(at(9)), spans: [] }
    const turn = findZhishuTaskTurn({
      messages: [user('q1', 0), reply('a1', 1, 3600, { stats: { runtimeTiming } })],
      rows: {},
      anchorId: 'a1'
    })

    expect(turn?.period?.until).toBe(Date.parse(at(9)) + 5000)
  })

  it('waits for the turn to finish and leaves imported history alone', () => {
    const find = (message: CherryUIMessage, liveMessageIds: string[] = []) =>
      findZhishuTaskTurn({ messages: [user('q1', 0), message], rows: {}, anchorId: message.id, liveMessageIds })

    expect(find(reply('a1', 1, 2, { status: 'pending' }))).toBeNull()
    expect(find(reply('a1', 1, 2), ['a1'])).toBeNull()
    expect(find(reply('a1', 1, 2, { provenance: { source: 'codex' } as never }))).toBeNull()
    expect(find(reply('a1', 1, 2))).not.toBeNull()
  })
})

describe('findZhishuWorkPeriods', () => {
  it('covers every finished turn, without the time in between and the turn still running', () => {
    const periods = findZhishuWorkPeriods([
      user('q1', 0),
      reply('a1', 10, 20),
      reply('a2', 30, 40),
      user('q2', 600),
      reply('a3', 610, 620),
      user('q3', 900),
      reply('a4', 910, 910, { status: 'pending' })
    ])

    expect(periods).toEqual([
      { since: Date.parse(at(10)) - 2000, until: Date.parse(at(40)) + 5000 },
      { since: Date.parse(at(610)) - 2000, until: Date.parse(at(620)) + 5000 }
    ])
  })
})

describe('mergeZhishuTaskFiles', () => {
  it('shows a file once, however its path is written', () => {
    const files = mergeZhishuTaskFiles(
      [{ path: 'out/Report.xlsx', description: 'Report' }],
      ['C:\\Work\\out\\report.xlsx', 'C:\\Work\\chart.png'],
      'C:\\Work'
    )

    expect(files).toEqual([{ path: 'out/Report.xlsx', description: 'Report' }, { path: 'C:\\Work\\chart.png' }])
  })

  it('keeps files apart that differ only in case where the system does', () => {
    expect(mergeZhishuTaskFiles([{ path: '/work/A.pdf' }], ['/work/a.pdf', '/work/A.pdf'], '/work')).toHaveLength(2)
  })
})
