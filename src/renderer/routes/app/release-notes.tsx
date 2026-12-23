import { createFileRoute } from '@tanstack/react-router'

import ReleaseNotesPage from '@renderer/pages/releaseNotes/ReleaseNotesPage'
import { leaveZhishuHiddenRoute } from '@renderer/services/zhishuHiddenRoute'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

export const Route = createFileRoute('/app/release-notes')({
  // Hidden in the Zhishu build, which talks to the Zhishu site only.
  beforeLoad: ({ preload }) => {
    if (isZhishuManaged()) leaveZhishuHiddenRoute('/app/launchpad', preload)
  },
  component: ReleaseNotesPage
})
