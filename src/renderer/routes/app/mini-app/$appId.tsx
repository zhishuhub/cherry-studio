import { createFileRoute, redirect } from '@tanstack/react-router'

import MiniAppPage from '@renderer/pages/miniApps/MiniAppPage'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

export const Route = createFileRoute('/app/mini-app/$appId')({
  // Hidden in the Zhishu build, which talks to the Zhishu site only; DeepSeek Harness shows its local web UI here.
  beforeLoad: ({ params }) => {
    if (isZhishuManaged() && params.appId !== 'deepseek-harness-web') throw redirect({ to: '/app/launchpad' })
  },
  component: MiniAppPage
})
