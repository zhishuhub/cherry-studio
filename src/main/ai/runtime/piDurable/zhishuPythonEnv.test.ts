import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { withZhishuPythonEnv } from './zhishuPythonEnv'

describe('the Python environment of the agent’s commands', () => {
  let root: string
  let workspace: string
  let env: Record<string, string>
  const write = (...file: string[]) => {
    mkdirSync(path.join(root, ...file.slice(0, -1)), { recursive: true })
    writeFileSync(path.join(root, ...file), '')
  }
  // The Windows places are all named by variables, so the computer running the test has no say in the outcome.
  const build = () => withZhishuPythonEnv(env, workspace, 'win32')

  beforeEach(() => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    root = mkdtempSync(path.join(tmpdir(), 'zhishu-python-env-'))
    workspace = path.join(root, 'work', 'reports')
    mkdirSync(workspace, { recursive: true })
    env = {
      Path: 'C:\\Windows',
      APPDATA: path.join(root, 'roaming'),
      ProgramData: path.join(root, 'program-data'),
      USERPROFILE: path.join(root, 'home')
    }
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    rmSync(root, { recursive: true, force: true })
  })

  it('downloads Python and packages from mirrors and keeps the rest of the environment', () => {
    const result = build()
    expect(result).toMatchObject({ ...env, PYTHONIOENCODING: 'utf-8', UV_HTTP_TIMEOUT: '60' })
    expect(result.UV_DEFAULT_INDEX).toMatch(/^https:/)
    expect(result.PIP_INDEX_URL).toBe(result.UV_DEFAULT_INDEX)
    expect(result.UV_PYTHON_INSTALL_MIRROR).toMatch(/python-build-standalone$/)
  })

  // A company index must keep getting the requests for its private packages.
  it.each([
    ['a pip configuration of the user', () => write('roaming', 'pip', 'pip.ini')],
    ['a pip configuration of the computer', () => write('program-data', 'pip', 'pip.ini')],
    ['a uv configuration', () => write('roaming', 'uv', 'uv.toml')],
    ['an index in the environment', () => void Object.assign(env, { pip_extra_index_url: 'https://pypi.test/simple' })],
    ['a Python project around the workspace', () => write('work', 'pyproject.toml')]
  ])('leaves the download sources alone with %s', (_, setUp) => {
    setUp()
    const result = build()
    expect(result).not.toHaveProperty('UV_DEFAULT_INDEX')
    expect(result).not.toHaveProperty('PIP_INDEX_URL')
    expect(result).not.toHaveProperty('UV_PYTHON_INSTALL_MIRROR')
    expect(result.PYTHONIOENCODING).toBe('utf-8')
  })

  it('keeps what the user has set', () => {
    env.PYTHONIOENCODING = 'gbk'
    env.UV_HTTP_TIMEOUT = '300'
    expect(build()).toMatchObject({ PYTHONIOENCODING: 'gbk', UV_HTTP_TIMEOUT: '300' })
  })

  it('changes nothing in the upstream build', () => {
    vi.unstubAllGlobals()
    expect(build()).toEqual(env)
  })
})
