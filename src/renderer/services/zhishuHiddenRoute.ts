import { redirect } from '@tanstack/react-router'

import i18n from '@renderer/i18n/resolver'
import { toast } from '@renderer/services/toast'

/**
 * Zhishu build: a page this build hides was opened (an old link, the assistant, a shortcut). Say so, then go to
 * `to`, instead of a silent jump. Link preloading (`preload`) stays quiet.
 */
export function leaveZhishuHiddenRoute(to: '/app/launchpad' | '/settings/provider', preload: boolean): never {
  if (!preload) toast.info(i18n.t('zhishu.route_unavailable'))
  throw redirect({ to })
}
