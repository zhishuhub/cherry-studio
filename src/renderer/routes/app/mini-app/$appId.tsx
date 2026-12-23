import { createFileRoute } from '@tanstack/react-router'

import MiniAppPage from '@renderer/pages/miniApps/MiniAppPage'
import { leaveZhishuHiddenRoute } from '@renderer/services/zhishuHiddenRoute'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

export const Route = createFileRoute('/app/mini-app/$appId')({
  // Hidden in the Zhishu build, which talks to the Zhishu site only; DeepSeek Harness shows its local web UI here.
  beforeLoad: ({ params, preload }) => {
    if (isZhishuManaged() && params.appId !== 'deepseek-harness-web') leaveZhishuHiddenRoute('/app/launchpad', preload)
  },
  component: MiniAppPage
})
