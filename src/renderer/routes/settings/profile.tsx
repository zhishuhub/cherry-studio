import { createFileRoute, redirect } from '@tanstack/react-router'

import { ProfileSettings } from '@renderer/pages/settings/ProfileSettings'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

export const Route = createFileRoute('/settings/profile')({
  // The Zhishu build has the avatar and nickname on the account page.
  beforeLoad: () => {
    if (isZhishuManaged()) throw redirect({ to: '/settings/provider' })
  },
  component: ProfileSettings
})
