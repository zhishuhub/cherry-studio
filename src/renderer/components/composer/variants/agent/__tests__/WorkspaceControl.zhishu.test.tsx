import { mockUseQuery } from '@test-mocks/renderer/useDataApi'
import { render, screen } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type * as CherryStudioUi from '@cherrystudio/ui'
import i18n from '@renderer/i18n/resolver'

import { WorkspaceControl } from '../AgentConversationControls'

vi.mock('@cherrystudio/ui', async (importOriginal) => importOriginal<typeof CherryStudioUi>())

const appFolder = { id: 'system-1', type: 'system', name: 'Internal', path: '/internal/system' } as const

const renderControl = (onWorkspaceChange?: () => void) =>
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <WorkspaceControl
        workspace={appFolder}
        workspaceId={null}
        selectWorkspaceLabel="选择文件夹"
        side="top"
        compact
        onWorkspaceChange={onWorkspaceChange}
      />
    </SWRConfig>
  )

beforeEach(async () => {
  vi.stubGlobal('__ZHISHU_MANAGED__', true)
  mockUseQuery.mockImplementation(() => ({
    data: undefined,
    isLoading: false,
    isRefreshing: false,
    refetch: vi.fn().mockResolvedValue(undefined),
    mutate: vi.fn().mockResolvedValue(undefined)
  }))
  await i18n.changeLanguage('zh-CN')
})

afterEach(async () => {
  vi.stubGlobal('__ZHISHU_MANAGED__', false)
  await i18n.changeLanguage('en-US')
})

it('offers to choose a folder while there still is a choice', () => {
  renderControl(vi.fn())
  expect(screen.getByRole('button', { name: '选择文件夹' })).toBeEnabled()
})

it('says that no folder was chosen once the task has started', () => {
  renderControl()
  expect(screen.getByRole('button', { name: '没选文件夹' })).toBeDisabled()
})
