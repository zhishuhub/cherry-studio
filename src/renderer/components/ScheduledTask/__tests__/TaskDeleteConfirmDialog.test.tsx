// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { mockUseQuery } from '@test-mocks/renderer/useDataApi'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as CherryStudioUi from '@cherrystudio/ui'
import i18n from '@renderer/i18n/resolver'

vi.mock('@cherrystudio/ui', async (importOriginal) => importOriginal<typeof CherryStudioUi>())

import { TaskDeleteConfirmDialog } from '../TaskDeleteConfirmDialog'

const defaultQuery = mockUseQuery.getMockImplementation()!

function serveCount(count: number) {
  mockUseQuery.mockImplementation((path, options) =>
    path === '/agent-tasks/:taskId/related-conversations'
      ? { data: { count }, isLoading: false, isRefreshing: false, error: undefined, refetch: vi.fn(), mutate: vi.fn() }
      : defaultQuery(path, options)
  )
}

function renderDialog() {
  const onConfirm = vi.fn(async () => true)
  render(<TaskDeleteConfirmDialog open onOpenChange={vi.fn()} taskId="task" onConfirm={onConfirm} />)
  return onConfirm
}

beforeEach(async () => {
  await i18n.changeLanguage('en-US')
})

afterEach(() => {
  cleanup()
  vi.stubGlobal('__ZHISHU_MANAGED__', false)
  mockUseQuery.mockImplementation(defaultQuery)
})

describe('deleting a scheduled task', () => {
  it('offers to delete its related conversations, counted, and passes the choice', async () => {
    serveCount(2)
    const onConfirm = renderDialog()
    const user = userEvent.setup()

    const option = screen.getByRole('checkbox', { name: 'Also delete 2 related sessions' })
    expect(option).not.toBeChecked()
    await user.click(option)
    expect(screen.getByText(i18n.t('agent.tasks.delete.conversationsHint'))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(onConfirm).toHaveBeenCalledWith({ deleteConversations: true })
  })

  // The conversations move to the archive; "delete" said the opposite, next to a task that really is deleted.
  it('says in the Zhishu build that the results are archived', () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    serveCount(2)
    renderDialog()
    expect(screen.getByRole('checkbox', { name: 'Also archive its 2 result records' })).not.toBeChecked()
  })

  it('keeps conversations by default and hides the option when there are none', async () => {
    serveCount(0)
    const onConfirm = renderDialog()

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Delete' }))

    expect(onConfirm).toHaveBeenCalledWith({ deleteConversations: false })
  })
})
