import { createFileRoute } from '@tanstack/react-router'

import MiniAppsPage from '@renderer/pages/miniApps/MiniAppsPage'
import { leaveZhishuHiddenRoute } from '@renderer/services/zhishuHiddenRoute'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

export const Route = createFileRoute('/app/mini-app/')({
  // Hidden in the Zhishu build, which talks to the Zhishu site only.
  beforeLoad: ({ preload }) => {
    if (isZhishuManaged()) leaveZhishuHiddenRoute('/app/launchpad', preload)
  },
  component: MiniAppsPage
})
