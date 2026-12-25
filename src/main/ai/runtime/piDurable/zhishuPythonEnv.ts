import { existsSync } from 'node:fs'
import path from 'node:path'

import { CHINA_PIP_INDEXES } from '@main/utils/packageRegistry'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

/** The host the app installs its own Python from (`pythonRuntime.ts`); uv checks what it downloads by checksum. */
const PYTHON_MIRROR = 'https://registry.npmmirror.com/-/binary/python-build-standalone'

/** Settings of pip and uv that decide where packages or Python come from, whichever of them the user has set. */
const SOURCE_SETTING = /^(PIP|UV)_.*(INDEX|CONFIG|MIRROR|FIND_LINKS|OFFLINE)/i
const PROJECT_FILES = ['pyproject.toml', 'uv.toml', 'uv.lock']

/**
 * The environment for the agent's own commands, with downloads of Python and its packages pointed at mirrors: office
 * files are made with `uv run --with …`, and from mainland China the default hosts are slow or out of reach.
 *
 * The sources stay as they are where someone chose their own: a company index must keep getting the requests for its
 * private packages, and a project's lock file would be rewritten with the mirror's addresses.
 */
export function withZhishuPythonEnv(
  env: Record<string, string>,
  cwd: string,
  platform: NodeJS.Platform = process.platform
): Record<string, string> {
  if (!isZhishuManaged()) return env
  const wanted: Record<string, string> = {
    // Python on Chinese Windows otherwise prints in the system code page, and the agent reads that as garbage.
    PYTHONIOENCODING: 'utf-8',
    UV_HTTP_TIMEOUT: '60'
  }
  if (!hasOwnSources(env, cwd, platform)) {
    wanted.UV_DEFAULT_INDEX = CHINA_PIP_INDEXES[0]
    wanted.PIP_INDEX_URL = CHINA_PIP_INDEXES[0]
    wanted.UV_PYTHON_INSTALL_MIRROR = PYTHON_MIRROR
  }
  // Windows reads names in any case, so what the user set there counts however it is written.
  const taken = new Set(Object.keys(env).map((name) => name.toUpperCase()))
  return { ...env, ...Object.fromEntries(Object.entries(wanted).filter(([name]) => !taken.has(name))) }
}

function hasOwnSources(env: Record<string, string>, cwd: string, platform: NodeJS.Platform): boolean {
  return (
    Object.keys(env).some((name) => SOURCE_SETTING.test(name)) ||
    userConfigFiles(env, platform).some((file) => existsSync(file)) ||
    isInsidePythonProject(cwd)
  )
}

/** Where pip and uv look for their configuration, for the user and for the whole computer. */
function userConfigFiles(env: Record<string, string>, platform: NodeJS.Platform): string[] {
  const read = (name: string) => Object.entries(env).find(([key]) => key.toUpperCase() === name)?.[1]
  const under = (folder: string | undefined, ...files: string[]) =>
    folder ? files.map((file) => path.join(folder, file)) : []
  if (platform === 'win32') {
    return [
      ...under(read('APPDATA'), 'pip/pip.ini', 'uv/uv.toml'),
      ...under(read('PROGRAMDATA'), 'pip/pip.ini', 'uv/uv.toml'),
      ...under(read('USERPROFILE'), 'pip/pip.ini')
    ]
  }
  const home = read('HOME')
  return [
    ...under(home, '.pip/pip.conf', '.config/pip/pip.conf', '.config/uv/uv.toml'),
    ...under(read('XDG_CONFIG_HOME'), 'pip/pip.conf', 'uv/uv.toml'),
    ...(platform === 'darwin'
      ? [...under(home, 'Library/Application Support/pip/pip.conf'), '/Library/Application Support/pip/pip.conf']
      : []),
    '/etc/pip.conf',
    '/etc/xdg/pip/pip.conf',
    '/etc/uv/uv.toml',
    '/etc/xdg/uv/uv.toml'
  ]
}

/** uv takes the project, its sources and its lock file from the nearest parent folder that has them. */
function isInsidePythonProject(cwd: string): boolean {
  for (let folder = path.resolve(cwd); ; folder = path.dirname(folder)) {
    if (PROJECT_FILES.some((file) => existsSync(path.join(folder, file)))) return true
    if (path.dirname(folder) === folder) return false
  }
}
