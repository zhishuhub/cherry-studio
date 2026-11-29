import { createFileRoute, redirect } from '@tanstack/react-router'

import MiniAppsPage from '@renderer/pages/miniApps/MiniAppsPage'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

export const Route = createFileRoute('/app/mini-app/')({
  // Hidden in the Zhishu build, which talks to the Zhishu site only.
  beforeLoad: () => {
    if (isZhishuManaged()) throw redirect({ to: '/app/launchpad' })
  },
  component: MiniAppsPage
})
