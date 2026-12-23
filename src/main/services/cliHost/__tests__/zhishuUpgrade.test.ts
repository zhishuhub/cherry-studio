import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BaseService } from '@main/core/lifecycle'

import { LocalAgentInstallService } from '../LocalAgentInstallService'

const mocks = vi.hoisted(() => ({
  findZhishuNodeCommand: vi.fn(),
  publishZhishuNodeCommand: vi.fn(),
  node: { home: '/private-node', bin: '/private-node/bin' }
}))
vi.mock('../zhishuNode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../zhishuNode')>()),
  ensureZhishuNode: async () => mocks.node,
  findZhishuNodeCommand: mocks.findZhishuNodeCommand,
  publishZhishuNodeCommand: mocks.publishZhishuNodeCommand
}))
vi.mock('@main/utils/shellEnv', () => ({
  refreshShellEnv: async () => ({}),
  getRawShellEnv: async () => ({ PATH: '/usr/bin' })
}))

type Internals = {
  detect: () => Promise<unknown>
  closeIdleAgentSessions: () => Promise<boolean>
  installPackage: (recipe: unknown, env: Record<string, string>, command: string) => Promise<undefined>
  verifyInstalledExecutable: () => Promise<void>
}

const isWindows = process.platform === 'win32'
const NPM_SHIM = [
  '@ECHO off',
  'SETLOCAL',
  'endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*',
  ''
].join('\r\n')

describe('upgrading coding tools in the Zhishu build', () => {
  let folder = ''

  /** Lays Codex out the way `npm install -g --prefix` does and returns the command's path. */
  async function installWithNpm(prefix: string): Promise<string> {
    const root = isWindows ? path.join(prefix, 'node_modules') : path.join(prefix, 'lib', 'node_modules')
    const directory = path.join(root, '@openai', 'codex')
    await mkdir(path.join(directory, 'bin'), { recursive: true })
    await writeFile(
      path.join(directory, 'package.json'),
      JSON.stringify({ name: '@openai/codex', version: '0.177.1', bin: { codex: 'bin/codex.js' } })
    )
    await writeFile(path.join(directory, 'bin', 'codex.js'), '')
    if (isWindows) {
      await writeFile(path.join(prefix, 'codex.cmd'), NPM_SHIM)
      return path.join(prefix, 'codex.cmd')
    }
    await mkdir(path.join(prefix, 'bin'), { recursive: true })
    await symlink(path.join(directory, 'bin', 'codex.js'), path.join(prefix, 'bin', 'codex'))
    // The site's one-click setup links the command into ~/.local/bin.
    await symlink(path.join(prefix, 'bin', 'codex'), path.join(folder, 'codex'))
    return path.join(folder, 'codex')
  }

  function serviceWithCodexAt(installedPath: string) {
    const service = new LocalAgentInstallService()
    const internals = service as unknown as Internals
    vi.spyOn(internals, 'detect').mockResolvedValue({ source: 'system', path: installedPath, version: '0.177.1' })
    vi.spyOn(internals, 'closeIdleAgentSessions').mockResolvedValue(true)
    vi.spyOn(internals, 'verifyInstalledExecutable').mockResolvedValue(undefined)
    return { service, installPackage: vi.spyOn(internals, 'installPackage').mockResolvedValue(undefined) }
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    BaseService.resetInstances()
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ version: '0.180.0' }) }))
    )
    mocks.findZhishuNodeCommand.mockResolvedValue(undefined)
    folder = await mkdtemp(path.join(os.tmpdir(), 'zhishu-upgrade-'))
  })
  afterEach(async () => {
    vi.unstubAllGlobals()
    await rm(folder, { recursive: true, force: true })
  })

  it('upgrades a Codex this app installed in its private folder', async () => {
    mocks.findZhishuNodeCommand.mockResolvedValue(mocks.node)
    const { service, installPackage } = serviceWithCodexAt('/acp/bin/codex')

    expect(await service.getVersion('codex', true)).toEqual({ current: '0.177.1', latest: '0.180.0', canUpgrade: true })
    expect(fetch).toHaveBeenCalledWith('https://registry.npmmirror.com/%40openai%2Fcodex/latest', expect.anything())
    expect(await service.install('codex', '0.180.0')).toMatchObject({ ok: true })
    expect(installPackage.mock.calls[0][1].NPM_CONFIG_PREFIX).toBe(mocks.node.home)
    expect(mocks.publishZhishuNodeCommand).toHaveBeenCalledOnce()
  })

  it('upgrades a Codex the user installed with npm where it is, without adding a second copy', async () => {
    const prefix = path.join(folder, 'codex-cli')
    const { service, installPackage } = serviceWithCodexAt(await installWithNpm(prefix))

    expect(await service.getVersion('codex', true)).toMatchObject({ canUpgrade: true })
    expect(await service.install('codex', '0.180.0')).toMatchObject({ ok: true })
    const [recipe, env] = installPackage.mock.calls[0]
    expect(recipe).toMatchObject({ args: ['install', '--global', '@openai/codex@0.180.0'] })
    // macOS resolves its temp folder through a link.
    expect(path.basename(env.NPM_CONFIG_PREFIX)).toBe('codex-cli')
    expect(mocks.publishZhishuNodeCommand).not.toHaveBeenCalled()
  })

  it('leaves a Codex that npm did not install alone', async () => {
    const command = path.join(folder, isWindows ? 'codex.exe' : 'codex')
    await writeFile(command, '')
    const { service, installPackage } = serviceWithCodexAt(command)

    expect(await service.getVersion('codex', true)).toMatchObject({ canUpgrade: false })
    expect(await service.install('codex', '0.180.0')).toEqual({ ok: false, reason: 'unsupported' })
    expect(installPackage).not.toHaveBeenCalled()
  })
})
