import { MockDataApiUtils, mockDataApiService } from '@test-mocks/renderer/DataApiService'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type ReactNode, useState } from 'react'
import { getI18n } from 'react-i18next'
import { SWRConfig } from 'swr'
import { beforeEach, expect, it, vi } from 'vitest'

import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@cherrystudio/ui'
import { ZHISHU_TASK_PAUSED_NOTIFICATION_KIND } from '@shared/data/presets/zhishuTasks'
import type { NotificationRecord } from '@shared/data/types/notification'

import { NotificationCenterButton, NotificationCenterProvider } from '../NotificationCenter'

vi.unmock('@cherrystudio/ui')
vi.unmock('@data/hooks/useDataApi')

// Selecting an entry closes the account menu, like in the sidebar; with the menu held open the click on the notice
// never lands.
function MenuHost({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(true)
  return (
    <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger>Account</DropdownMenuTrigger>
      <DropdownMenuContent aria-label="Account menu" onCloseAutoFocus={(event) => event.preventDefault()}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

beforeEach(async () => {
  MockDataApiUtils.resetMocks()
  vi.clearAllMocks()
  vi.mocked(window.api.ipcApi.request).mockResolvedValue({ ok: true, data: undefined })
  await getI18n().changeLanguage('en-us')
})

// Read as a task result it showed the task's name and "Interrupted", never that the task is paused now.
it('shows a paused-task notice in its own words and opens the task', async () => {
  const record: NotificationRecord = {
    id: 'c4519cf1-0405-4eb1-a18c-17b263872413',
    eventKey: 'zhishu:task-paused:job',
    category: 'system',
    kind: ZHISHU_TASK_PAUSED_NOTIFICATION_KIND,
    title: 'A scheduled task was paused',
    message: 'It failed 3 times in a row.',
    createdAt: Date.now(),
    readAt: null,
    dismissedAt: null,
    target: {
      kind: 'scheduled-task',
      taskId: 'task',
      result: { source: 'scheduled-task', status: 'interrupted', name: 'Morning brief' }
    }
  }
  mockDataApiService.get.mockImplementation(async (path) =>
    path === '/notifications' ? { items: [record] } : { count: 1 }
  )
  const user = userEvent.setup()
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <NotificationCenterProvider>
        <MenuHost>
          <NotificationCenterButton />
        </MenuHost>
      </NotificationCenterProvider>
    </SWRConfig>
  )
  await user.click(await screen.findByRole('menuitem', { name: /Notifications/ }))

  const item = await screen.findByRole('button', { name: record.title })
  expect(item).toHaveTextContent(record.message)
  expect(screen.queryByText('Interrupted')).not.toBeInTheDocument()

  await user.click(item)
  expect(window.api.ipcApi.request).toHaveBeenCalledWith('notification.activate', { id: record.id })
})
