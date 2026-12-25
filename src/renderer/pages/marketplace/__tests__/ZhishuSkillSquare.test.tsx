import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { takeZhishuSkillExample } from '@renderer/services/zhishuSkillExample'
import type { InstalledSkill } from '@shared/data/types/agent'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  launchSkill: vi.fn(async () => undefined),
  openRoute: vi.fn(),
  patch: vi.fn(),
  prefill: vi.fn(),
  request: vi.fn(),
  servers: [] as { id: string; name: string }[],
  skills: [] as unknown[]
}))

type Slot = { children?: ReactNode }

vi.mock('@cherrystudio/ui', () => ({
  Badge: ({ children }: Slot) => <span>{children}</span>,
  Button: ({ children, onClick, disabled }: ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button type="button" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
  Dialog: ({ children }: Slot) => <div role="dialog">{children}</div>,
  Input: () => <input />,
  ScrollArea: ({ children }: Slot) => <div>{children}</div>
}))
vi.mock('../MarketplaceComponents', () => ({
  MarketplaceCard: ({ name, onOpen }: { name: string; onOpen: () => void }) => (
    <button type="button" onClick={onOpen}>
      {name}
    </button>
  ),
  MarketplaceCategoryFilter: () => null,
  MarketplaceDetailBody: ({ children }: Slot) => <div>{children}</div>,
  MarketplaceDetailContent: ({ children }: Slot) => <div>{children}</div>,
  MarketplaceDetailFooter: ({ children }: Slot) => <div>{children}</div>,
  MarketplaceDetailHeader: () => null,
  MarketplaceDetailProperties: () => null,
  MarketplaceGrid: ({ items, renderItem }: { items: { id: string }[]; renderItem: (item: unknown) => ReactNode }) =>
    items.map((item) => <div key={item.id}>{renderItem(item)}</div>),
  MarketplaceLoadState: () => null
}))
vi.mock('@renderer/components/icons/SvgIcon', () => ({ McpLogo: () => null }))
vi.mock('@renderer/components/resourceCatalog/ResourceCatalogSearchInput', () => ({
  ResourceCatalogSearchInput: () => null
}))
vi.mock('@renderer/components/composer/variants/shared/useComposerPrefill', () => ({
  requestComposerPrefill: mocks.prefill
}))
vi.mock('@renderer/hooks/useMcpServer', () => ({
  useMcpServers: () => ({ mcpServers: mocks.servers, addMcpServer: vi.fn() })
}))
vi.mock('@renderer/hooks/useSkillLauncher', () => ({ useSkillLauncher: () => mocks.launchSkill }))
vi.mock('@renderer/hooks/useSkills', () => ({
  useInstalledSkills: () => ({ skills: mocks.skills }),
  useSkillInstall: () => ({ install: vi.fn() })
}))
vi.mock('@renderer/ipc', () => ({ ipcApi: { request: mocks.request } }))
vi.mock('@renderer/services/mainWindowNavigation', () => ({ openRoute: mocks.openRoute }))
vi.mock('@renderer/services/website', () => ({ openExternalWebsite: vi.fn() }))
vi.mock('@data/DataApiService', () => ({ dataApiService: { get: mocks.get, patch: mocks.patch } }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

import ZhishuSkillSquare from '../ZhishuSkillSquare'

const card = (overrides: Record<string, unknown>) => ({
  category: 'office',
  summary: 'summary',
  repo_url: 'https://github.com/owner/kit',
  install_prompt: 'install it',
  ...overrides
})
const excelCard = card({
  id: 'mcp-excel',
  kind: 'mcp',
  configuration_name: 'excel',
  title: 'Excel 表格',
  example: '把这个表按月汇总'
})
const resumeCard = card({
  id: 'skill-resume',
  kind: 'skill',
  configuration_name: 'resume',
  title: '简历',
  example: '这是我的简历，帮我看看',
  desktop_install: { skill_dirs: ['https://github.com/owner/kit/tree/main/skills/resume'] }
})
const resumeSkill = { id: 'skill-1', name: 'resume', folderName: 'resume', sourceUrl: null } as InstalledSkill

const renderSquare = () =>
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <ZhishuSkillSquare />
    </SWRConfig>
  )

describe('ZhishuSkillSquare on installed cards', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.servers = [{ id: 'server-1', name: 'excel' }]
    mocks.skills = [resumeSkill]
    mocks.get.mockResolvedValue({ items: [{ id: 'assistant-1', mcps: [] }] })
    mocks.patch.mockResolvedValue(undefined)
    mocks.request.mockImplementation(async (route: string) => {
      if (route === 'zhishu.get_skill_catalog') return { cards: [excelCard, resumeCard], categories: [] }
      if (route === 'ai.agent.assistant_session.create') return { sessionId: 'session-1' }
      return undefined
    })
  })

  it('opens a new task that has the tool and its example typed in, and leaves the clipboard alone', async () => {
    const user = userEvent.setup()
    renderSquare()

    await user.click(await screen.findByRole('button', { name: 'Excel 表格' }))
    expect(screen.queryByRole('button', { name: 'zhishu.skills.copy_prompt' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'zhishu.skills.try_now' }))

    await waitFor(() => expect(mocks.openRoute).toHaveBeenCalledWith('/app/agents', { sessionId: 'session-1' }))
    expect(mocks.patch).toHaveBeenCalledWith('/agents/assistant-1', { body: { mcps: ['server-1'] } })
    expect(mocks.prefill).toHaveBeenCalledWith('agent-session:session-1', '把这个表按月汇总')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('tries a skill with the example of its card', async () => {
    const user = userEvent.setup()
    renderSquare()

    await user.click(await screen.findByRole('button', { name: '简历' }))
    await user.click(screen.getByRole('button', { name: 'zhishu.skills.try_now' }))

    await waitFor(() => expect(mocks.launchSkill).toHaveBeenCalledWith(resumeSkill))
    expect(takeZhishuSkillExample('skill-1')).toBe('这是我的简历，帮我看看')
  })
})
