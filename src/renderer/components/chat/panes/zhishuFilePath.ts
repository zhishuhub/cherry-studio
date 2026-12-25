import { expandHomeRelativePath } from '@renderer/utils/filePath'

import { getArtifactPaneSelectionPath, resolveArtifactPaneFileSelection } from './artifactPanePath'

const WINDOWS_PATH = /^(?:[A-Za-z]:|\\\\)/

/**
 * One spelling per file, to compare paths with: agents write relative paths and either slash, Windows ignores case,
 * and macOS may spell accented letters differently. Not for showing or opening.
 */
export function toComparablePath(rawPath: string, folder: string | undefined): string {
  let path = expandHomeRelativePath(rawPath.trim())
  try {
    const selection = resolveArtifactPaneFileSelection(folder, path)
    if (selection) path = getArtifactPaneSelectionPath(selection)
  } catch {
    // Not a path this device understands: compare it as written.
  }
  const comparable = path.normalize('NFC')
  return WINDOWS_PATH.test(comparable) ? comparable.replaceAll('/', '\\').toLowerCase() : comparable
}

/** Whether the file lies in the folder, going by the path alone. */
export function isPathInFolder(rawPath: string, folder: string): boolean {
  const root = toComparablePath(folder, undefined)
  const separator = WINDOWS_PATH.test(root) ? '\\' : '/'
  return toComparablePath(rawPath, folder).startsWith(root.endsWith(separator) ? root : `${root}${separator}`)
}
