import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ButtonHTMLAttributes } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ErrorClassification } from '@renderer/utils/errorClassifier'

import type { MessageListActions, MessageListItem } from '../../types'

const mocks = vi.hoisted(() => ({
  actions: {} as MessageListActions,
  messages: [] as MessageListItem[],
  generating: false,
  balance: undefined as { display: string; low: boolean } | undefined,
  execute: vi.fn(),
  request: vi.fn(),
  prefill: vi.fn()
}))

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
vi.mock('@cherrystudio/ui', () => ({
  Button: ({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) => <button {...props}>{children}</button>
}))
vi.mock('@renderer/ipc', () => ({ ipcApi: { request: mocks.request } }))
vi.mock('@renderer/hooks/command', () => ({
  useCommandRuntime: () => ({ execute: mocks.execute, hasHandler: () => true })
}))
vi.mock('@renderer/hooks/useZhishuBalance', () => ({ useZhishuBalance: () => ({ balance: { data: mocks.balance } }) }))
vi.mock('@renderer/services/zhishuAppPage', () => ({ openZhishuKeysPage: vi.fn() }))
vi.mock('@renderer/services/zhishuDiskCleanup', () => ({ openZhishuDiskCleanup: vi.fn() }))
vi.mock('@renderer/components/composer/variants/shared/useComposerPrefill', () => ({
  requestComposerPrefill: mocks.prefill
}))
vi.mock('../../MessageListProvider', () => ({
  useMessageListActions: () => mocks.actions,
  useMessageListMessages: () => mocks.messages,
  useOptionalMessageListGenerating: () => mocks.generating
}))

import { ZhishuErrorActions } from '../ZhishuErrorActions'

const RETRY = 'zhishu.error_action.retry'
const RESUME = 'zhishu.error_action.resume'
const COMPACT = 'zhishu.error_action.compact'
const SWITCH_MODEL = 'zhishu.error_action.switch_model'

const failed: MessageListItem = {
  id: 'reply',
  role: 'assistant',
  topicId: 'topic',
  parentId: 'question',
  createdAt: '2026-01-01T00:00:00.000Z',
  status: 'error',
  modelId: 'zhishu::gpt'
}
const inTask: MessageListItem = { ...failed, topicId: 'agent-session:session-1' }

function show(message: MessageListItem, category: ErrorClassification['category'], onCardClick = vi.fn()) {
  if (!mocks.messages.length) mocks.messages = [message]
  render(
    <div onClick={onCardClick}>
      <ZhishuErrorActions
        message={message}
        classification={{ category, i18nKey: `error.diagnosis.${category}`, navTarget: null }}
        hasOwnButton={false}
      />
    </div>
  )
}

describe('ZhishuErrorActions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.actions = { sendMessage: vi.fn().mockResolvedValue(true), regenerateMessage: vi.fn() }
    mocks.messages = []
    mocks.generating = false
    mocks.balance = undefined
  })

  it('answers a failed chat reply again without opening the card, once for a double click', async () => {
    let finish = () => {}
    mocks.actions.regenerateMessage = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))
    const onCardClick = vi.fn()
    show(failed, 'server', onCardClick)

    await userEvent.dblClick(screen.getByRole('button', { name: RETRY }))
    expect(mocks.actions.regenerateMessage).toHaveBeenCalledExactlyOnceWith('reply')
    expect(screen.getByRole('button', { name: RETRY })).toBeDisabled()
    await act(async () => finish())
    expect(onCardClick).not.toHaveBeenCalled()
  })

  it('asks a stopped task to go on from what is done', async () => {
    show(inTask, 'network')
    await userEvent.click(screen.getByRole('button', { name: RESUME }))
    expect(mocks.actions.sendMessage).toHaveBeenCalledExactlyOnceWith('zhishu.error_action.resume_text')
  })

  it('retries only the failed model when several answered, with its own model', async () => {
    mocks.actions.regenerateMessageUsingModel = vi.fn()
    mocks.messages = [failed, { ...failed, id: 'other', status: 'success', modelId: 'zhishu::claude' }]
    show(failed, 'server')

    expect(screen.queryByRole('button', { name: SWITCH_MODEL })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: RETRY }))
    expect(mocks.actions.regenerateMessageUsingModel).toHaveBeenCalledExactlyOnceWith('reply', 'zhishu::gpt')
    expect(mocks.actions.regenerateMessage).not.toHaveBeenCalled()
  })

  it('offers another try after the model picker was opened from a model error', async () => {
    show(failed, 'model')
    expect(screen.queryByRole('button', { name: RETRY })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: SWITCH_MODEL }))
    expect(mocks.execute).toHaveBeenCalledExactlyOnceWith('chat.model.select')
    expect(screen.getByRole('button', { name: RETRY })).toBeEnabled()
  })

  it('waits for a top-up before offering another try on an empty balance', () => {
    mocks.balance = { display: '$0.01', low: true }
    show(failed, 'quota')
    expect(screen.queryByRole('button', { name: RETRY })).not.toBeInTheDocument()
  })

  it('offers another try once the balance is back', () => {
    mocks.balance = { display: '$20.00', low: false }
    show(failed, 'quota')
    expect(screen.getByRole('button', { name: RETRY })).toBeEnabled()
  })

  it('compacts a task that grew too long and leaves the next message for the user to send', async () => {
    let finish = (_result: { accepted: boolean }) => {}
    mocks.request.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    mocks.actions.notifyInfo = vi.fn()
    show(inTask, 'context_length')
    await userEvent.click(screen.getByRole('button', { name: COMPACT }))
    expect(mocks.actions.notifyInfo).toHaveBeenCalledExactlyOnceWith('zhishu.error_action.compacting')
    expect(mocks.prefill).not.toHaveBeenCalled()
    await act(async () => finish({ accepted: true }))

    expect(mocks.request).toHaveBeenCalledExactlyOnceWith('ai.agent.session.run_slash_command', {
      sessionId: 'session-1',
      text: '/compact'
    })
    await waitFor(() => expect(mocks.prefill).toHaveBeenCalledOnce())
    expect(mocks.prefill).toHaveBeenCalledWith('agent-session:session-1', 'zhishu.error_action.resume_text')
    expect(mocks.actions.sendMessage).not.toHaveBeenCalled()
  })

  it('says so when the task can not be compacted', async () => {
    mocks.request.mockResolvedValue({ accepted: false, unrecognized: true })
    mocks.actions.notifyWarning = vi.fn()
    show(inTask, 'context_length')
    await userEvent.click(screen.getByRole('button', { name: COMPACT }))
    await waitFor(() =>
      expect(mocks.actions.notifyWarning).toHaveBeenCalledExactlyOnceWith('zhishu.error_action.compact_failed')
    )
    expect(mocks.prefill).not.toHaveBeenCalled()
  })

  it('shows nothing on an older failure or where nothing can be sent', () => {
    mocks.messages = [failed, { ...failed, id: 'next', role: 'user', parentId: 'reply' }]
    show(failed, 'server')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()

    mocks.messages = [failed]
    mocks.actions = { regenerateMessage: vi.fn() }
    show(failed, 'server')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('keeps the button off while another reply is being written, without opening the card', async () => {
    mocks.generating = true
    const onCardClick = vi.fn()
    show(failed, 'server', onCardClick)
    const button = screen.getByRole('button', { name: RETRY })
    expect(button).toBeDisabled()

    // The disabled button takes no pointer events, so this is where a click on it lands.
    await userEvent.click(button.parentElement!)
    expect(onCardClick).not.toHaveBeenCalled()
  })
})
