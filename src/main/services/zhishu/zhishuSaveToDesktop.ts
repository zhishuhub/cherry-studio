import path from 'node:path'

import { application } from '@application'
import { copyNew, lstat, remove } from '@main/utils/file'
import type { ZhishuDesktopCopy } from '@shared/ipc/schemas/zhishu'
import { type AbsoluteFilePath, AbsoluteFilePathSchema } from '@shared/types/file'

const MAX_COPIES = 100

/** Copies one file to the desktop. A name already in use there gets a number, nothing is overwritten. */
export async function saveToDesktop(source: AbsoluteFilePath): Promise<ZhishuDesktopCopy> {
  const { dir, base, name, ext } = path.parse(source)
  const info = await lstatOrMissing(source)
  if (!info) return { status: 'missing', name: base }
  if (!info.isFile) return { status: 'not_file', name: base }
  const desktop = application.getPath('sys.desktop')
  if (path.relative(desktop, dir) === '') return { status: 'already', name: base }

  for (let copy = 0; copy < MAX_COPIES; copy++) {
    const fileName = copy === 0 ? base : `${name} (${copy})${ext}`
    const target = AbsoluteFilePathSchema.parse(path.join(desktop, fileName))
    if (await lstatOrMissing(target)) continue
    try {
      // Fails when the name was taken meanwhile, so two quick clicks can't overwrite each other.
      await copyNew(source, target)
    } catch (error) {
      if (errorCode(error) === 'EEXIST') continue
      // Half a file must not look like the finished one, e.g. when the disk is full.
      await remove(target).catch(() => undefined)
      throw error
    }
    return { status: 'saved', name: fileName }
  }
  throw new Error(`No free name for ${base} on the desktop`)
}

async function lstatOrMissing(target: AbsoluteFilePath) {
  try {
    return await lstat(target)
  } catch (error) {
    if (errorCode(error) === 'ENOENT' || errorCode(error) === 'ENOTDIR') return undefined
    throw error
  }
}

function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | undefined)?.code
}
