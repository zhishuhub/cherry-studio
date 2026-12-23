import { createFileRoute } from '@tanstack/react-router'

import ApiGatewayPage from '@renderer/pages/apiGateway/ApiGatewayPage'
import { leaveZhishuHiddenRoute } from '@renderer/services/zhishuHiddenRoute'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

export const Route = createFileRoute('/app/api-gateway')({
  // Other apps connect to Zhishu with their own site keys (one-click setup), not through this app's account.
  beforeLoad: ({ preload }) => {
    if (isZhishuManaged()) leaveZhishuHiddenRoute('/app/launchpad', preload)
  },
  component: ApiGatewayPage
})
