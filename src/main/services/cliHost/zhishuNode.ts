import fs from 'node:fs/promises'
import path from 'node:path'

import { loggerService } from '@logger'
import { systemAgentEntry } from '@main/ai/runtime/cli/installedCli'
import { isWin } from '@main/core/platform'
import { mergePathPrefixes } from '@main/utils/binaryEnv'

import { installBinaryAgent } from './installBinary'
import { getBinaryAgentInstallation, ownsNpmExecutable } from './uninstall'

const logger = loggerService.withContext('ZhishuNode')

const NODE_EXECUTABLE = 'zhishu-node'
// DeepSeek Harness requires Node.js >= 24.9; Codex and Grok Build accept any current LTS.
const NODE_MAJOR = 24
const NODE_MIRRORS = ['https://cdn.npmmirror.com/binaries/node', 'https://nodejs.org/dist']

export type ZhishuNode = { home: string; bin: string }

let pending: Promise<ZhishuNode> | undefined

/**
 * Zhishu build: the private Node.js that npm-distributed agents install into and run on, so a machine without Node.js
 * (or with one too old for DeepSeek Harness) can still use them. It is a checksum-verified binary-agent bundle under
 * the ACP agents directory, outside Cherry's managed paths; downloaded on first use, shared by concurrent installs.
 */
export function ensureZhishuNode(signal: AbortSignal): Promise<ZhishuNode> {
  pending ??= (async () => (await findZhishuNode()) ?? (await downloadZhishuNode(signal)))().finally(() => {
    pending = undefined
  })
  return pending
}

async function findZhishuNode(): Promise<ZhishuNode | undefined> {
  const installation = await getBinaryAgentInstallation(NODE_EXECUTABLE, systemAgentEntry(NODE_EXECUTABLE)).catch(
    () => undefined
  )
  if (!installation) return undefined
  const files = path.join(installation.bundle, 'files')
  const name = (await fs.readdir(files)).find((entry) => entry.startsWith('node-v'))
  if (!name) return undefined
  const home = path.join(files, name)
  return { home, bin: isWin ? home : path.join(home, 'bin') }
}

async function fetchOk(url: string, signal: AbortSignal): Promise<Response> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Node.js download failed: HTTP ${response.status} for ${url}`)
  return response
}

// The list comes from nodejs.org when it answers, so a tampered mirror can't vouch for its own archive.
async function fetchChecksums(mirror: string, version: string, signal: AbortSignal): Promise<string> {
  const official = 'https://nodejs.org/dist'
  if (mirror !== official) {
    try {
      const timeout = AbortSignal.any([signal, AbortSignal.timeout(15_000)])
      return await (await fetchOk(`${official}/${version}/SHASUMS256.txt`, timeout)).text()
    } catch (error) {
      if (signal.aborted) throw error
      logger.warn('nodejs.org checksums unreachable; using the mirror list', { mirror, version })
    }
  }
  return (await fetchOk(`${mirror}/${version}/SHASUMS256.txt`, signal)).text()
}

async function downloadZhishuNode(signal: AbortSignal): Promise<ZhishuNode> {
  const platform = isWin ? 'win' : process.platform
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const extension = isWin ? 'zip' : 'tar.gz'
  const stable = new RegExp(`^v${NODE_MAJOR}\\.\\d+\\.\\d+$`)
  let failure: unknown
  for (const mirror of NODE_MIRRORS) {
    try {
      const releases: Array<{ version: string }> = await (await fetchOk(`${mirror}/index.json`, signal)).json()
      const version = releases.find((release) => stable.test(release.version))?.version
      if (!version) throw new Error(`No Node.js ${NODE_MAJOR} release is listed`)
      const archive = `node-${version}-${platform}-${arch}.${extension}`
      const checksums = await fetchChecksums(mirror, version, signal)
      const sha256 = checksums
        .split('\n')
        .map((line) => line.trim().split(/\s+/))
        .find(([, file]) => file === archive)?.[0]
      if (!sha256) throw new Error(`No checksum is published for ${archive}`)
      const home = `node-${version}-${platform}-${arch}`
      await installBinaryAgent(
        NODE_EXECUTABLE,
        {
          manager: 'binary',
          version: version.slice(1),
          archive: `${mirror}/${version}/${archive}`,
          cmd: `${home}/${isWin ? 'node.exe' : 'bin/node'}`,
          sha256
        },
        signal,
        undefined,
        undefined,
        true
      )
      const node = await findZhishuNode()
      if (!node) throw new Error('Node.js is missing after installation')
      return node
    } catch (error) {
      signal.throwIfAborted()
      failure = error
    }
  }
  throw failure
}

/** The private npm's environment: its Node.js first on PATH and the given global prefix, whatever ~/.npmrc says. */
export function zhishuNodeEnv(
  env: Record<string, string>,
  node: ZhishuNode,
  prefix = node.home
): Record<string, string> {
  const merged = mergePathPrefixes(env, [node.bin])
  for (const key of Object.keys(merged)) if (key.toLowerCase() === 'npm_config_prefix') delete merged[key]
  return { ...merged, NPM_CONFIG_PREFIX: prefix }
}

export function zhishuNpm(node: ZhishuNode): string {
  return path.join(node.bin, isWin ? 'npm.cmd' : 'npm')
}

function commandWrapper(node: ZhishuNode, executable: string): string {
  if (isWin) {
    const escape = (value: string) => value.replace(/%/g, '%%')
    return `@echo off\r\nset "PATH=${escape(node.bin)};%PATH%"\r\n"${escape(path.join(node.bin, `${executable}.cmd`))}" %*\r\n`
  }
  const quote = (value: string) => `'${value.replace(/'/g, "'\\''")}'`
  return `#!/bin/sh\nPATH=${quote(node.bin)}:"$PATH"\nexport PATH\nexec ${quote(path.join(node.bin, executable))} "$@"\n`
}

const WRAPPER_PATTERN = isWin
  ? /^@echo off\r\nset "PATH=[^"\r\n]+;%PATH%"\r\n"[^"\r\n]+" %\*\r\n$/
  : /^#!\/bin\/sh\nPATH='[^\n]*':"\$PATH"\nexport PATH\nexec '[^\n]*' "\$@"\n$/

/** Expose a command the private npm installed at the ACP bin entry, where agent discovery looks. */
export async function publishZhishuNodeCommand(node: ZhishuNode, executable: string): Promise<void> {
  await fs.access(path.join(node.bin, isWin ? `${executable}.cmd` : executable))
  const entry = systemAgentEntry(executable)
  const current = await fs.readFile(entry, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined
    throw error
  })
  if (current !== undefined && !WRAPPER_PATTERN.test(current)) throw new Error(`${entry} belongs to another program`)
  await fs.mkdir(path.dirname(entry), { recursive: true })
  await fs.writeFile(entry, commandWrapper(node, executable), { mode: 0o755 })
}

/** The private Node.js that owns this installed command, when the command is its unchanged ACP bin entry. */
export async function findZhishuNodeCommand(
  executable: string,
  installedPath: string
): Promise<ZhishuNode | undefined> {
  const entry = systemAgentEntry(executable)
  const same = isWin
    ? path.resolve(installedPath).toLowerCase() === path.resolve(entry).toLowerCase()
    : path.resolve(installedPath) === path.resolve(entry)
  if (!same) return undefined
  const node = await findZhishuNode()
  const content = await fs.readFile(entry, 'utf8').catch(() => undefined)
  return node && content === commandWrapper(node, executable) ? node : undefined
}

/**
 * The npm prefix the user installed this command under (`npm install -g`, or the site's one-click setup), so the
 * private npm can upgrade it in place. Undefined when npm did not install it there or the folder is not writable.
 */
export async function findNpmPrefix(packageName: string, installedPath: string): Promise<string | undefined> {
  let prefix = path.dirname(installedPath)
  let root = path.join(prefix, 'node_modules')
  if (!isWin) {
    // The command may be a link from another folder, like the one-click setup's ~/.local/bin/codex.
    const command = await fs.realpath(installedPath).catch(() => '')
    const end = command.lastIndexOf(`/lib/node_modules/${packageName}/`)
    if (end <= 0) return undefined
    prefix = command.slice(0, end)
    root = path.join(prefix, 'lib', 'node_modules')
  }
  if (!(await ownsNpmExecutable(root, packageName, installedPath))) return undefined
  const writable = await fs.access(root, fs.constants.W_OK).then(
    () => true,
    () => false
  )
  return writable ? prefix : undefined
}
