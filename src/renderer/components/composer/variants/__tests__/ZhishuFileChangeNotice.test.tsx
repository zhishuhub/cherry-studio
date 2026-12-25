import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolCallView } from '@renderer/components/chat/messages/tools/model/toolCallView'

import { ZhishuApprovalFolderContext } from '../zhishuApprovalFolder'
import { ZhishuFileChangeNotice } from '../ZhishuFileChangeNotice'

const { request } = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@renderer/ipc', () => ({ ipcApi: { request } }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

function renderNotice(toolName: string, input: unknown, folder: string | undefined = '/work') {
  const toolCall: ToolCallView = {
    id: 'c1',
    identity: { toolCallId: 'c1', wireName: toolName, displayName: toolName, toolType: 'provider' },
    input,
    execution: { phase: 'awaiting-approval' },
    turnEnded: false
  }
  return render(
    <ZhishuApprovalFolderContext value={folder}>
      <ZhishuFileChangeNotice toolCall={toolCall}>
        <p>risk summary</p>
      </ZhishuFileChangeNotice>
    </ZhishuApprovalFolderContext>
  )
}

describe('ZhishuFileChangeNotice', () => {
  beforeEach(() => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    // No answer from the disk: the path alone decides.
    request.mockReset().mockRejectedValue(new Error('offline'))
  })
  afterEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', false))

  it('says plainly what a write in the task folder does, with the real path', () => {
    renderNotice('Write', { file_path: '/work/报价单.md', content: 'x' })

    expect(screen.getByText('zhishu.approval.file_change')).toBeInTheDocument()
    expect(screen.getByText('/work/报价单.md')).toBeInTheDocument()
    expect(screen.queryByText('risk summary')).not.toBeInTheDocument()
  })

  it('warns about a file outside the folder', () => {
    renderNotice('Edit', { file_path: '/work/../home/.bashrc' })

    expect(screen.getByText('zhishu.approval.file_outside').parentElement).toHaveClass('text-destructive')
  })

  it('warns about a file that a link in the folder leads elsewhere', async () => {
    request.mockResolvedValue(false)
    renderNotice('Write', { file_path: '/work/link/a.md', content: 'x' })

    await waitFor(() => expect(screen.getByText('zhishu.approval.file_outside')).toBeInTheDocument())
    expect(request).toHaveBeenCalledWith('zhishu.is_in_task_folder', { path: '/work/link/a.md', folder: '/work' })
  })

  it.each([
    ['a command', 'Bash', { command: 'rm -rf .' }, '/work'],
    ['a write without a path', 'Write', { content: 'x' }, '/work'],
    ['a write from an unknown folder', 'Write', { file_path: '/work/a.md' }, '']
  ])('keeps the usual risk summary for %s', (_, toolName, input, folder) => {
    renderNotice(toolName, input, folder)

    expect(screen.getByText('risk summary')).toBeInTheDocument()
  })

  it('stays out of the way in the original build', () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
    renderNotice('Write', { file_path: '/work/a.md' })

    expect(screen.getByText('risk summary')).toBeInTheDocument()
  })
})
