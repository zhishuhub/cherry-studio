import { createFileRoute, redirect } from '@tanstack/react-router'

import ReleaseNotesPage from '@renderer/pages/releaseNotes/ReleaseNotesPage'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

export const Route = createFileRoute('/app/release-notes')({
  // Hidden in the Zhishu build, which talks to the Zhishu site only.
  beforeLoad: () => {
    if (isZhishuManaged()) throw redirect({ to: '/app/launchpad' })
  },
  component: ReleaseNotesPage
})
