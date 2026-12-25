import fsp from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { application } from '@application'

const { getById } = vi.hoisted(() => ({ getById: vi.fn() }))
vi.mock('@data/services/AgentSessionService', () => ({ agentSessionService: { getById } }))

import { findChangedFiles, isInTaskFolder, listZhishuTaskFiles } from '../zhishuTaskFiles'

const DAY = 24 * 60 * 60 * 1000

describe('files an agent turn left behind', () => {
  let folder: string
  let now: number

  beforeEach(async () => {
    folder = await fsp.realpath(await fsp.mkdtemp(path.join(tmpdir(), 'zhishu-task-files-')))
    now = Date.now()
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await fsp.rm(folder, { recursive: true, force: true })
  })

  async function write(name: string) {
    const target = path.join(folder, name)
    await fsp.mkdir(path.dirname(target), { recursive: true })
    await fsp.writeFile(target, 'x')
    return target
  }

  const names = (files: string[]) => files.map((file) => path.relative(folder, file).replaceAll('\\', '/')).sort()

  it('lists result files in subfolders and leaves out scripts, hidden files and dependencies', async () => {
    await write('报价单.xlsx')
    await write('out/幻灯片.pptx')
    await write('make_report.py')
    await write('.cache/a.png')
    await write('~$报价单.xlsx')
    await write('node_modules/pkg/logo.png')

    const files = await findChangedFiles(folder, { periods: [{ since: now - DAY, until: now + DAY }] })

    expect(names(files)).toEqual(['out/幻灯片.pptx', '报价单.xlsx'])
  })

  it('adds text files only when asked, and never scripts', async () => {
    await write('纪要.md')
    await write('make_report.py')
    const periods = [{ since: now - DAY, until: now + DAY }]

    expect(await findChangedFiles(folder, { periods })).toEqual([])
    expect(names(await findChangedFiles(folder, { periods, includeText: true }))).toEqual(['纪要.md'])
  })

  it('leaves out files that did not change in that time', async () => {
    await write('later.docx')

    expect(await findChangedFiles(folder, { periods: [{ since: now - 2 * DAY, until: now - DAY }] })).toEqual([])
  })

  it('takes the files of several turns and leaves out what changed in between', async () => {
    for (const [name, daysAgo] of [
      ['first.xlsx', 9],
      ['by_hand.xlsx', 6],
      ['second.xlsx', 3]
    ] as const) {
      const file = await write(name)
      await fsp.utimes(file, new Date(now - daysAgo * DAY), new Date(now - daysAgo * DAY))
    }

    const files = await findChangedFiles(folder, {
      periods: [
        { since: now - 10 * DAY, until: now - 8 * DAY },
        { since: now - 4 * DAY, until: now - 2 * DAY }
      ]
    })

    expect(names(files)).toEqual(['first.xlsx', 'second.xlsx'])
  })

  it('counts a copied file by its creation time when it kept the modification time of the original', async () => {
    const copied = await write('模板.docx')
    // A later time, because macOS moves the creation time back together with an earlier one.
    await fsp.utimes(copied, new Date(now + 2 * DAY), new Date(now + 2 * DAY))

    const files = await findChangedFiles(folder, { periods: [{ since: now - DAY, until: now + DAY }] })

    expect(names(files)).toEqual(['模板.docx'])
  })

  it('does not follow a linked folder', async () => {
    const outside = await fsp.realpath(await fsp.mkdtemp(path.join(tmpdir(), 'zhishu-outside-')))
    try {
      await fsp.writeFile(path.join(outside, 'secret.pdf'), 'x')
      await fsp.symlink(outside, path.join(folder, 'link'), 'junction')

      expect(await findChangedFiles(folder, { periods: [{ since: now - DAY, until: now + DAY }] })).toEqual([])
    } finally {
      await fsp.rm(outside, { recursive: true, force: true })
    }
  })

  it('is empty for a folder that is gone', async () => {
    expect(await findChangedFiles(path.join(folder, 'gone'), { periods: [{ since: 0, until: now + DAY }] })).toEqual([])
  })

  it('follows links to see whether a write stays in the folder', async () => {
    const outside = await fsp.realpath(await fsp.mkdtemp(path.join(tmpdir(), 'zhishu-outside-')))
    try {
      await fsp.symlink(outside, path.join(folder, 'link'), 'junction')

      expect(await isInTaskFolder(path.join('new', 'a.md'), folder)).toBe(true)
      expect(await isInTaskFolder(path.join(folder, 'link', 'a.md'), folder)).toBe(false)
      expect(await isInTaskFolder(`@${path.join(outside, 'a.md')}`, folder)).toBe(false)
    } finally {
      await fsp.rm(outside, { recursive: true, force: true })
    }
  })

  it('looks only at the top of the home folder and of the folders around it', async () => {
    await write('top.pdf')
    await write('Documents/deep.pdf')
    getById.mockReturnValue({ workspace: { path: folder } })
    const query = { sessionId: 's1', periods: [{ since: now - DAY, until: now + DAY }] }

    expect(names(await listZhishuTaskFiles(query))).toEqual(['Documents/deep.pdf', 'top.pdf'])

    for (const home of [folder, path.join(folder, 'me')]) {
      vi.spyOn(application, 'getPath').mockReturnValue(home)
      expect(names(await listZhishuTaskFiles(query))).toEqual(['top.pdf'])
    }
  })
})
