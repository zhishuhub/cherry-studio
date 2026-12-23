import { githubUiPlugin } from '@cherrystudio/plugin-github/ui'
import type { UiPluginModule } from '@cherrystudio/plugin-sdk/ui'
import { vcsUiPlugin } from '@cherrystudio/plugin-vcs/ui'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

/**
 * Single allowlisted bootstrap entry for first-party built-in UI plugins.
 * All other files under `src/renderer/**` are prohibited by Oxlint from
 * importing concrete `@cherrystudio/plugin-*` packages.
 */
export function getBuiltinUiPlugins(): readonly UiPluginModule[] {
  // The Zhishu build leaves out GitHub: pull requests and issues need a GitHub account and its command-line tool.
  return isZhishuManaged() ? [vcsUiPlugin] : [vcsUiPlugin, githubUiPlugin]
}
