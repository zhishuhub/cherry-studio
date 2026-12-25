import { render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import type * as ReactI18next from 'react-i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MessageListProvider } from '@renderer/components/chat/messages/MessageListProvider'
import type { ToolCallView } from '@renderer/components/chat/messages/tools/model/toolCallView'
import { MessageReportArtifacts } from '@renderer/components/chat/messages/tools/agent/ReportArtifacts'
import { ZhishuListedArtifactsContext } from '@renderer/components/chat/messages/tools/agent/zhishuListedArtifacts'
import { defaultMessageRenderConfig, type MessageListProviderValue } from '@renderer/components/chat/messages/types'
import type { CherryUIMessage } from '@shared/data/types/message'

import { useZhishuOverviewStatus } from '../../useZhishuTaskFiles'
import type { ZhishuTaskTurn } from '../../zhishuTaskTurn'
import type { AgentRightPaneStatus } from '../AgentRightPane/agentRightPaneProjection'
import { ZhishuTaskFiles } from '../ZhishuTaskFiles'

const mocks = vi.hoisted(() => ({ request: vi.fn(), success: vi.fn(), error: vi.fn() }))

vi.mock('@renderer/ipc', () => ({ ipcApi: { request: mocks.request } }))
vi.mock('@renderer/hooks/useExternalOpenTargets', () => ({
  useExternalOpenTargets: () => ({ data: undefined, error: undefined, targets: [], openTarget: vi.fn() })
}))
vi.mock('@renderer/components/OpenTarget', () => ({
  getOpenTargetBadge: () => undefined,
  getOpenTargetLabel: () => 'File manager',
  OpenTargetIcon: () => null
}))
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactI18next>()),
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => [key, ...Object.values(values ?? {})].join(' ')
  })
}))

function renderInList(ui: ReactNode) {
  const value: MessageListProviderValue = {
    state: {
      topic: { id: 'topic-1', name: 'Topic' } as MessageListProviderValue['state']['topic'],
      messages: [],
      partsByMessageId: {},
      messageNavigation: 'none',
      estimateSize: 0,
      overscan: 0,
      loadOlderDelayMs: 0,
      loadingResetDelayMs: 0,
      renderConfig: defaultMessageRenderConfig
    },
    actions: {
      openArtifactFile: vi.fn(),
      resolvePath: (path) => (path.startsWith('/') ? path : `/work/${path}`),
      notifySuccess: mocks.success,
      notifyError: mocks.error
    },
    meta: { selectionLayer: false }
  }
  return render(<MessageListProvider value={value}>{ui}</MessageListProvider>)
}

const turn = (period: ZhishuTaskTurn['period'], reported: ZhishuTaskTurn['reported'] = []): ZhishuTaskTurn => ({
  anchorId: 'a1',
  period,
  reported,
  reportedCallIds: new Set()
})

describe('ZhishuTaskFiles', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
  })

  afterEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', false))

  it('puts the files found in the folder next to the ones the agent named, each once', async () => {
    mocks.request.mockResolvedValue(['/work/out/报价单.xlsx', '/work/out/图表.png'])
    renderInList(
      <ZhishuTaskFiles
        sessionId="s1"
        turn={turn({ since: 1, until: 2 }, [{ path: 'out/报价单.xlsx' }])}
        folder="/work"
        isAppFolder
        isCodingTool={false}
      />
    )

    await screen.findByText('图表.png')
    expect(screen.getAllByText('报价单.xlsx')).toHaveLength(1)
    expect(screen.getByText('zhishu.task_files.made')).toBeInTheDocument()
    expect(mocks.request).toHaveBeenCalledWith('zhishu.list_task_files', {
      sessionId: 's1',
      periods: [{ since: 1, until: 2 }],
      includeText: true
    })
  })

  it('does not claim the files in a folder of the user’s own, and saves a copy to the desktop', async () => {
    mocks.request.mockImplementation(async (route: string) =>
      route === 'zhishu.list_task_files' ? ['/work/a.pdf'] : { status: 'saved', name: 'a (1).pdf' }
    )
    renderInList(
      <ZhishuTaskFiles
        sessionId="s2"
        turn={turn({ since: 1, until: 2 })}
        folder="/work"
        isAppFolder={false}
        isCodingTool
      />
    )

    expect(await screen.findByText('zhishu.task_files.changed')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'zhishu.task_files.save a.pdf' }))

    expect(mocks.request).toHaveBeenCalledWith('zhishu.save_to_desktop', { path: '/work/a.pdf' })
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('zhishu.task_files.saved a (1).pdf'))
  })

  it('shows nothing for a turn that made no files', async () => {
    mocks.request.mockResolvedValue([])
    renderInList(
      <ZhishuTaskFiles
        sessionId="s3"
        turn={turn({ since: 1, until: 2 })}
        folder="/work"
        isAppFolder
        isCodingTool={false}
      />
    )

    await waitFor(() => expect(mocks.request).toHaveBeenCalled())
    expect(screen.queryByText('zhishu.task_files.made')).not.toBeInTheDocument()
  })

  it('leaves out of the message what this block lists or stands in for', () => {
    const view: ToolCallView = {
      id: 'c1',
      identity: {
        toolCallId: 'c1',
        wireName: 'report_artifacts',
        displayName: 'report_artifacts',
        toolType: 'builtin'
      },
      input: { artifacts: [{ path: '/work/a.pdf' }] },
      execution: { phase: 'done', output: { storage: 'inline', raw: 'ok', isError: false } },
      turnEnded: false
    }
    renderInList(
      <ZhishuListedArtifactsContext value={{ callIds: new Set(['c1']), replacesFileChanges: true }}>
        <MessageReportArtifacts toolResponses={[view]} changedPaths={['/work/make_pdf.py']} />
      </ZhishuListedArtifactsContext>
    )

    expect(screen.queryByText('a.pdf')).not.toBeInTheDocument()
    expect(screen.queryByText('make_pdf.py')).not.toBeInTheDocument()
  })
})

describe('useZhishuOverviewStatus', () => {
  const status = {
    artifacts: [{ toolCallId: 'c1', path: 'out/报价单.xlsx', name: '报价单.xlsx', description: '给客户的' }]
  } as unknown as AgentRightPaneStatus
  const reply = (id: string, second: number): CherryUIMessage => ({
    id,
    role: 'assistant',
    parts: [],
    metadata: {
      createdAt: `2026-01-01T00:00:${second}.000Z`,
      updatedAt: `2026-01-01T00:00:${second + 5}.000Z`,
      status: 'success'
    }
  })
  const messages: CherryUIMessage[] = [reply('a1', 10), { id: 'q2', role: 'user', parts: [] }, reply('a2', 40)]
  const renderOverview = (sessionId: string) =>
    renderHook(() => useZhishuOverviewStatus(status, { sessionId, folder: '/work', isCodingTool: false }, messages))

  beforeEach(() => vi.clearAllMocks())
  afterEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', false))

  it('adds the files found for every turn to the ones the agent named', async () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    mocks.request.mockResolvedValue(['/work/out/报价单.xlsx', '/work/图表.png'])
    const { result } = renderOverview('o1')

    await waitFor(() => expect(result.current.artifacts).toHaveLength(2))
    expect(result.current.artifacts[0]).toBe(status.artifacts[0])
    expect(result.current.artifacts[1]).toMatchObject({ path: '/work/图表.png', name: '图表.png' })
    expect(mocks.request).toHaveBeenCalledExactlyOnceWith(
      'zhishu.list_task_files',
      expect.objectContaining({ sessionId: 'o1', periods: [expect.anything(), expect.anything()] })
    )
  })

  // The overview is not mounted anew for another task, and an empty one asks for no files that could replace these.
  it('does not carry the files of one task over to the next', async () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    mocks.request.mockResolvedValue(['/work/图表.png'])
    const none = { artifacts: [] } as unknown as AgentRightPaneStatus
    const { result, rerender } = renderHook(
      ({ sessionId, shown }: { sessionId: string; shown: CherryUIMessage[] }) =>
        useZhishuOverviewStatus(none, { sessionId, folder: '/work', isCodingTool: false }, shown),
      { initialProps: { sessionId: 'o3', shown: messages } }
    )
    await waitFor(() => expect(result.current.artifacts).toHaveLength(1))

    rerender({ sessionId: 'o4', shown: [] })
    expect(result.current.artifacts).toEqual([])
  })

  it('stays with the named files in other builds', () => {
    const { result } = renderOverview('o2')

    expect(result.current).toBe(status)
    expect(mocks.request).not.toHaveBeenCalled()
  })
})
