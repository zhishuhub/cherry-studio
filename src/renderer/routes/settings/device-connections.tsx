import { createFileRoute } from '@tanstack/react-router'

import { DeviceConnectionsSettings } from '@renderer/pages/settings/DeviceConnectionsSettings'
import { leaveZhishuHiddenRoute } from '@renderer/services/zhishuHiddenRoute'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

export const Route = createFileRoute('/settings/device-connections')({
  // Hidden in the Zhishu build, which talks to the Zhishu site only.
  beforeLoad: ({ preload }) => {
    if (isZhishuManaged()) leaveZhishuHiddenRoute('/settings/provider', preload)
  },
  component: DeviceConnectionsSettings
})
