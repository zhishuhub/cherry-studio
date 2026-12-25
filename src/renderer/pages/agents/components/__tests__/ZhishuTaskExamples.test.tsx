import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ZhishuTaskExamples } from '../ZhishuTaskExamples'

const mocks = vi.hoisted(() => ({ request: vi.fn(), prefill: vi.fn(), openRoute: vi.fn(), error: vi.fn() }))

vi.mock('@renderer/ipc', () => ({ ipcApi: { request: mocks.request } }))
vi.mock('@renderer/components/composer/variants/shared/useComposerPrefill', () => ({
  requestComposerPrefill: mocks.prefill
}))
vi.mock('@renderer/services/mainWindowNavigation', () => ({ openRoute: mocks.openRoute }))
vi.mock('@renderer/services/toast', () => ({ toast: { error: mocks.error } }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

describe('ZhishuTaskExamples', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.request.mockResolvedValue({ sessionId: 's1' })
  })

  it('opens a new task with the example typed in, for the user to send', async () => {
    render(<ZhishuTaskExamples />)
    await userEvent.click(screen.getByText('zhishu.examples.task.briefing.title'))

    await waitFor(() => expect(mocks.openRoute).toHaveBeenCalledWith('/app/agents', { sessionId: 's1' }))
    expect(mocks.request).toHaveBeenCalledExactlyOnceWith('ai.agent.assistant_session.create', {})
    expect(mocks.prefill).toHaveBeenCalledWith(expect.stringContaining('s1'), 'zhishu.examples.task.briefing.prompt')
  })

  it('lets the agent ask what to schedule', async () => {
    render(<ZhishuTaskExamples />)
    await userEvent.click(screen.getByRole('button', { name: 'zhishu.examples.task.ask_agent' }))

    await waitFor(() =>
      expect(mocks.openRoute).toHaveBeenCalledWith('/app/agents', { intent: 'task', sessionId: 's1' })
    )
    expect(mocks.prefill).not.toHaveBeenCalled()
  })

  it('stays usable when the task could not be opened', async () => {
    mocks.request.mockRejectedValue(new Error('offline'))
    render(<ZhishuTaskExamples />)
    const button = screen.getByRole('button', { name: 'zhishu.examples.task.ask_agent' })
    await userEvent.click(button)

    await waitFor(() => expect(mocks.error).toHaveBeenCalled())
    expect(button).toBeEnabled()
  })
})
