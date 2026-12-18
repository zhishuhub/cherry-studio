import { type FC, lazy, type ReactNode, Suspense } from 'react'

import { usePreference } from '@data/hooks/usePreference'
import { ConversationSidebarToggleButton } from '@renderer/components/chat/shell/ConversationSidebarToggleButton'
import { ConversationTopBarPortalHost } from '@renderer/components/chat/shell/ConversationTopBarPortal'
import { NavbarHeader } from '@renderer/components/Navbar'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

// Zhishu build only: loaded on demand so the upstream chat bar pulls in none of the account code.
const ZhishuBalanceChip = lazy(() => import('@renderer/components/ZhishuBalanceChip'))

interface HeaderNavbarProps {
  conversationControls?: ReactNode
  showSidebarControls?: boolean
  sidebarOpen?: boolean
  onSidebarToggle?: () => void
}

const HeaderNavbar: FC<HeaderNavbarProps> = ({
  conversationControls,
  showSidebarControls = true,
  sidebarOpen,
  onSidebarToggle
}) => {
  const [preferredShowSidebar] = usePreference('topic.tab.show')
  const showSidebar = sidebarOpen ?? preferredShowSidebar

  return (
    <NavbarHeader className="home-navbar relative" style={{ height: 'var(--navbar-height)' }}>
      <div className="-mx-1 flex h-full min-w-0 flex-1 items-center justify-between overflow-hidden">
        <div data-navbar-left-occupant className="flex min-w-0 flex-1 items-center overflow-hidden">
          {showSidebarControls && (
            <ConversationSidebarToggleButton
              sidebarOpen={showSidebar}
              onSidebarToggle={onSidebarToggle}
              tooltipPlacement="bottom"
            />
          )}
          <ConversationTopBarPortalHost>{conversationControls}</ConversationTopBarPortalHost>
        </div>
        {isZhishuManaged() && (
          <Suspense fallback={null}>
            <ZhishuBalanceChip />
          </Suspense>
        )}
      </div>
    </NavbarHeader>
  )
}

export default HeaderNavbar
