import type { createBashTool } from '@earendil-works/pi-durable/tools'
import { afterEach, expect, it, vi } from 'vitest'

import { withZhishuUtf8Files } from './zhishuPowerShell'

type ShellTool = ReturnType<typeof createBashTool>
type ExecuteArgs = Parameters<ShellTool['execute']>

afterEach(() => vi.unstubAllGlobals())

const run = (command: string) => {
  const execute = vi.fn<(...args: ExecuteArgs) => void>()
  const tool = withZhishuUtf8Files({ name: 'powershell', execute } as unknown as ShellTool)
  void tool.execute({ command, timeout: 30 }, {} as ExecuteArgs[1], {} as ExecuteArgs[2])
  return execute.mock.calls[0][0]
}

it('sets the encoding of new text files and tables before the command, and of nothing else', () => {
  vi.stubGlobal('__ZHISHU_MANAGED__', true)
  const args = run('Get-Date > now.txt')
  const [setup, command] = args.command.split('\n')
  expect(command).toBe('Get-Date > now.txt')
  expect(setup.match(/'[A-Za-z-]+:Encoding'/g)).toEqual(["'Out-File:Encoding'", "'Export-Csv:Encoding'"])
  // PowerShell 6 and later already write UTF-8, without a mark at the start.
  expect(setup).toMatch(/^if \(\$PSVersionTable\.PSVersion\.Major -lt 6\) \{.*\}$/)
  expect(args.timeout).toBe(30)
})

it('passes the command on as it is in the upstream build', () => {
  expect(run('Get-Date > now.txt').command).toBe('Get-Date > now.txt')
})
