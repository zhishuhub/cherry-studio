import type { createBashTool } from '@earendil-works/pi-durable/tools'

import { isZhishuManaged } from '@shared/data/presets/zhishu'

type ShellTool = ReturnType<typeof createBashTool>

/**
 * Windows PowerShell 5.1 writes text files as UTF-16 and turns Chinese in exported tables into question marks. Only
 * these two change: `Set-Content` also rewrites the user's own files, which 5.1 reads in the system code page, and the
 * mark it would put at the start breaks scripts and JSON. `>` goes through Out-File.
 */
const UTF8_FILES_PREFIX =
  "if ($PSVersionTable.PSVersion.Major -lt 6) { $PSDefaultParameterValues['Out-File:Encoding'] = 'utf8'; $PSDefaultParameterValues['Export-Csv:Encoding'] = 'utf8' }"

/** The PowerShell tool, set up so files the agent writes in Chinese open readable. PowerShell 6+ needs nothing. */
export function withZhishuUtf8Files<T extends ShellTool>(tool: T): T {
  if (!isZhishuManaged()) return tool
  return {
    ...tool,
    execute: (args, api, context) =>
      tool.execute({ ...args, command: `${UTF8_FILES_PREFIX}\n${args.command}` }, api, context)
  }
}
