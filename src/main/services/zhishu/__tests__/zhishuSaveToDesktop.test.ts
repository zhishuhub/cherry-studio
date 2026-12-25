import fsp from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { application } from '@application'
import { AbsoluteFilePathSchema } from '@shared/types/file'

import { saveToDesktop } from '../zhishuSaveToDesktop'

describe('saveToDesktop', () => {
  let root: string
  let desktop: string

  beforeEach(async () => {
    root = await fsp.realpath(await fsp.mkdtemp(path.join(tmpdir(), 'zhishu-desktop-')))
    desktop = path.join(root, 'Desktop')
    await fsp.mkdir(desktop)
    vi.spyOn(application, 'getPath').mockReturnValue(desktop)
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await fsp.rm(root, { recursive: true, force: true })
  })

  const save = (...segments: string[]) => saveToDesktop(AbsoluteFilePathSchema.parse(path.join(root, ...segments)))

  it('never overwrites a file of the same name, not even for two clicks at once', async () => {
    await fsp.writeFile(path.join(root, '报价单.xlsx'), 'new')
    await fsp.writeFile(path.join(desktop, '报价单.xlsx'), 'mine')

    const results = await Promise.all([save('报价单.xlsx'), save('报价单.xlsx')])

    expect(results.map((result) => result.status)).toEqual(['saved', 'saved'])
    expect(results.map((result) => result.name).sort()).toEqual(['报价单 (1).xlsx', '报价单 (2).xlsx'])
    expect(await fsp.readFile(path.join(desktop, '报价单.xlsx'), 'utf8')).toBe('mine')
    expect(await fsp.readFile(path.join(desktop, '报价单 (1).xlsx'), 'utf8')).toBe('new')
  })

  it('says when the file is gone, is a folder, or is on the desktop already', async () => {
    await fsp.mkdir(path.join(root, 'folder'))
    await fsp.writeFile(path.join(desktop, 'a.pdf'), 'x')

    expect(await save('gone.pdf')).toEqual({ status: 'missing', name: 'gone.pdf' })
    expect(await save('folder')).toEqual({ status: 'not_file', name: 'folder' })
    expect(await save('Desktop', 'a.pdf')).toEqual({ status: 'already', name: 'a.pdf' })
    expect(await fsp.readdir(desktop)).toEqual(['a.pdf'])
  })
})
