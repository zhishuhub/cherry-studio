import { Outlet, useLocation, useNavigate } from '@tanstack/react-router'
import type { MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Tabs, TabsList, TabsTrigger } from '@cherrystudio/ui'

type ZhishuExtensionsTab = 'square' | 'skills' | 'mcp'

const TAB_ROUTES: Record<ZhishuExtensionsTab, string> = {
  square: '/app/marketplace',
  skills: '/app/marketplace/skills',
  mcp: '/app/marketplace/mcp'
}

function tabOf(pathname: string): ZhishuExtensionsTab {
  if (pathname.startsWith(TAB_ROUTES.skills)) return 'skills'
  if (pathname.startsWith(TAB_ROUTES.mcp)) return 'mcp'
  return 'square'
}

/**
 * Zhishu build: the site's skill square with the user's own skills and MCP tools beside it, instead of upstream's
 * Extensions Center (plugins, third-party sources, local scan).
 */
export function ZhishuExtensionsView({ onLinkClick }: { onLinkClick: (event: MouseEvent<HTMLDivElement>) => void }) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const navigate = useNavigate()

  return (
    <div
      data-ui="extensions.view"
      onClickCapture={onLinkClick}
      onAuxClickCapture={onLinkClick}
      className="flex h-full min-h-0 flex-1 flex-col">
      <Tabs
        variant="line"
        value={tabOf(pathname)}
        onValueChange={(tab) => void navigate({ to: TAB_ROUTES[tab as ZhishuExtensionsTab] })}
        className="shrink-0 px-4 pt-2">
        <TabsList aria-label={t('zhishu.skills.title')}>
          <TabsTrigger value="square">{t('zhishu.skills.title')}</TabsTrigger>
          <TabsTrigger value="skills">{t('zhishu.skills.my_skills')}</TabsTrigger>
          <TabsTrigger value="mcp">{t('zhishu.skills.my_mcp')}</TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden dark:[--settings-group-background:color-mix(in_srgb,var(--foreground)_3.5%,transparent)]">
        <Outlet />
      </div>
    </div>
  )
}
