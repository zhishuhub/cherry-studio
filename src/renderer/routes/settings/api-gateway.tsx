import { createFileRoute, redirect } from '@tanstack/react-router'

import { ApiGatewaySettings } from '@renderer/pages/settings/ToolSettings/ApiGatewaySettings'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

export const Route = createFileRoute('/settings/api-gateway')({
  // Other apps connect to Zhishu with their own site keys (one-click setup), not through this app's account.
  beforeLoad: () => {
    if (isZhishuManaged()) throw redirect({ to: '/settings/provider' })
  },
  component: ApiGatewaySettings
})
