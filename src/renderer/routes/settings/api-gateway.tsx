import { createFileRoute } from '@tanstack/react-router'

import { ApiGatewaySettings } from '@renderer/pages/settings/ToolSettings/ApiGatewaySettings'
import { leaveZhishuHiddenRoute } from '@renderer/services/zhishuHiddenRoute'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

export const Route = createFileRoute('/settings/api-gateway')({
  // Other apps connect to Zhishu with their own site keys (one-click setup), not through this app's account.
  beforeLoad: ({ preload }) => {
    if (isZhishuManaged()) leaveZhishuHiddenRoute('/settings/provider', preload)
  },
  component: ApiGatewaySettings
})
