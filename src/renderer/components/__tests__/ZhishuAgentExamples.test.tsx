import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { toast } from '@renderer/services/toast'
import type { AgentSessionEntity } from '@shared/data/api/schemas/agentSessions'

import ZhishuAgentExamples from '../ZhishuAgentExamples'

const mocks = vi.hoisted(() => ({ request: vi.fn(), prefill: vi.fn(), changeWorkspace: vi.fn() }))

vi.mock('@renderer/ipc', () => ({ ipcApi: { request: mocks.request } }))
vi.mock('@renderer/components/composer/variants/shared/useComposerPrefill', () => ({
  requestComposerPrefill: mocks.prefill
}))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

const TOPIC = 'agent-session:s1'
const ORGANIZE = 'zhishu.examples.agent.organize'
const SLIDES = 'zhishu.examples.agent.slides'

const examples = (workspace: { type: 'user' | 'system'; id: string; path?: string }, workspaceChanging = false) => (
  <ZhishuAgentExamples
    session={{ id: 's1', workspaceId: workspace.id, workspace } as AgentSessionEntity}
    onWorkspaceChange={mocks.changeWorkspace}
    workspaceChanging={workspaceChanging}
  />
)

const card = (key: string) => screen.getByRole('button', { name: new RegExp(`${key}.title`) })

/** The user picks `path`; the app knows that folder as `workspaceId`. */
const choosesFolder = (path: string, workspaceId: string) =>
  mocks.request.mockImplementation(async (route: string) =>
    route === 'file.select_folder' ? path : { id: workspaceId }
  )

describe('ZhishuAgentExamples', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.request.mockReset()
  })
  afterEach(cleanup)

  it('fills in an example that needs no folder', async () => {
    render(examples({ type: 'system', id: 'own' }))
    await userEvent.click(card(SLIDES))

    expect(mocks.prefill).toHaveBeenCalledExactlyOnceWith(TOPIC, `${SLIDES}.prompt`)
    expect(mocks.request).not.toHaveBeenCalled()
  })

  // Changing the folder remounts the composer: text sent earlier would land in the one being replaced.
  it('asks for a folder first and fills in the text once the task is in it', async () => {
    choosesFolder('D:/files', 'picked')
    const { rerender } = render(examples({ type: 'system', id: 'own' }))
    await userEvent.click(card(ORGANIZE))

    await waitFor(() => expect(mocks.changeWorkspace).toHaveBeenCalledExactlyOnceWith('picked'))
    expect(mocks.request).toHaveBeenLastCalledWith('ai.agent.workspace.register', { path: 'D:/files' })
    expect(mocks.prefill).not.toHaveBeenCalled()

    rerender(examples({ type: 'system', id: 'own' }, true))
    rerender(examples({ type: 'user', id: 'picked', path: 'D:/files' }))
    expect(mocks.prefill).toHaveBeenCalledExactlyOnceWith(TOPIC, `${ORGANIZE}.prompt`)
  })

  // A new task keeps the folder used last, so filling in the text right away could tidy up the wrong one.
  it('asks even when the task already has a folder, starting from that one', async () => {
    choosesFolder('D:/mine', 'mine')
    render(examples({ type: 'user', id: 'mine', path: 'D:/mine' }))
    await userEvent.click(card(ORGANIZE))

    await waitFor(() => expect(mocks.prefill).toHaveBeenCalledExactlyOnceWith(TOPIC, `${ORGANIZE}.prompt`))
    expect(mocks.request).toHaveBeenCalledWith('file.select_folder', {
      canCreateDirectory: true,
      defaultPath: 'D:/mine'
    })
    expect(mocks.changeWorkspace).not.toHaveBeenCalled()
  })

  it('forgets the text when the folder could not be changed', async () => {
    choosesFolder('D:/files', 'picked')
    const { rerender } = render(examples({ type: 'system', id: 'own' }))
    await userEvent.click(card(ORGANIZE))
    await waitFor(() => expect(mocks.changeWorkspace).toHaveBeenCalled())
    rerender(examples({ type: 'system', id: 'own' }, true))
    expect(card(ORGANIZE)).toBeDisabled()
    rerender(examples({ type: 'system', id: 'own' }))

    // Later the user moves the task to the same folder with the button below the text box.
    rerender(examples({ type: 'user', id: 'picked', path: 'D:/files' }))
    expect(mocks.prefill).not.toHaveBeenCalled()
  })

  it('does nothing when no folder is chosen, and says so when one cannot be added', async () => {
    mocks.request.mockResolvedValueOnce(null)
    render(examples({ type: 'system', id: 'own' }))
    await userEvent.click(card(ORGANIZE))
    await waitFor(() => expect(card(ORGANIZE)).toBeEnabled())
    expect(toast.error).not.toHaveBeenCalled()

    mocks.request.mockResolvedValueOnce('D:/files').mockRejectedValueOnce(new Error('denied'))
    await userEvent.click(card(ORGANIZE))
    await waitFor(() => expect(toast.error).toHaveBeenCalledOnce())
    expect(mocks.changeWorkspace).not.toHaveBeenCalled()
    expect(mocks.prefill).not.toHaveBeenCalled()
  })
})
