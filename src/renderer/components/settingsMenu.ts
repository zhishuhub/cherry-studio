import {
  Activity,
  Archive,
  AudioLines,
  Bell,
  Bot,
  Cloud,
  Command,
  Crop,
  FileBox,
  FileText,
  FlaskConical,
  Globe,
  HardDrive,
  Info,
  LayoutDashboard,
  MonitorSmartphone,
  MousePointer2,
  Package,
  Palette,
  PictureInPicture2,
  Radio,
  ScanText,
  Search,
  Settings2,
  Terminal,
  TextCursorInput,
  ToolCase,
  UserRound,
  Zap
} from 'lucide-react'
import type { ReactNode } from 'react'
import { createElement } from 'react'

import { McpLogo } from '@renderer/components/icons/SvgIcon'
import { parseAppRouteUrl } from '@renderer/utils/appRouteUrl'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import { isSettingsPath } from '@shared/data/types/settingsPath'

// Saved recent visits can still point to settings pages without a menu entry.
const nonMenuSectionTitles = new Map([
  ['/settings/search', 'common.search'],
  ['/settings/api-gateway', 'apiGateway.title']
])

/** Resolve the section label without changing the default settings tab title. */
export function getSettingsSectionTitleKey(url: string): string | undefined {
  if (!isSettingsPath(url)) return undefined
  const pathname = parseAppRouteUrl(url)?.pathname
  if (pathname === undefined) return undefined
  return (
    settingsMenu.find(({ route }) => pathname === route || pathname.startsWith(`${route}/`))?.titleKey ??
    nonMenuSectionTitles.get(pathname)
  )
}
export interface SettingsMenuEntry {
  /** Settings section route; also the aggregation key for `.search.ts` leaves */
  route: string
  /** i18n key of the menu title — always searchable as the section baseline */
  titleKey: string
  icon: ReactNode
  /** Optional badge label i18n key rendered on the right of the menu item */
  badgeKey?: string
  /** Optional tooltip i18n key for the menu item's badge */
  badgeTooltipKey?: string
  /** Group title key (`settings.menuGroups.*`); omitted for the ungrouped head section */
  groupKey?: string
}

export const BUILTIN_TOOLS_GROUP_KEY = 'settings.menuGroups.builtinTools'

/**
 * Single source of truth for the settings sidebar menu.
 * Array order = menu render order = search tie-break order.
 * Adding a settings section requires registering it here, which also makes its
 * title searchable — the settings search baseline is structural, not manual.
 */
const SETTINGS_MENU_ENTRIES: readonly SettingsMenuEntry[] = [
  { route: '/settings/profile', titleKey: 'settings.profile.title', icon: createElement(UserRound) },
  {
    route: '/settings/provider',
    titleKey: isZhishuManaged() ? 'zhishu.account.title' : 'settings.provider.title',
    icon: createElement(Cloud)
  },
  {
    route: '/settings/local-agents',
    titleKey: 'local_agents.title',
    icon: createElement(Bot),
    // Zhishu ships these tools ready to use; a Beta badge only worries beginners.
    ...(isZhishuManaged() ? {} : { badgeKey: 'local_agents.beta_badge', badgeTooltipKey: 'local_agents.beta_tooltip' })
  },
  { route: '/settings/model', titleKey: 'settings.model', icon: createElement(Package) },
  {
    route: '/settings/local-models',
    titleKey: 'settings.dependencies.localModels.title',
    icon: createElement(FileBox)
  },
  {
    route: '/settings/prompts',
    titleKey: 'settings.prompts.title',
    icon: createElement(Zap),
    groupKey: BUILTIN_TOOLS_GROUP_KEY
  },
  {
    route: '/settings/computer-use',
    titleKey: 'settings.computerUse.title',
    icon: createElement(MousePointer2),
    groupKey: BUILTIN_TOOLS_GROUP_KEY
  },
  {
    route: '/settings/browser',
    titleKey: 'settings.browser.title',
    icon: createElement(Globe),
    groupKey: BUILTIN_TOOLS_GROUP_KEY
  },
  {
    route: '/settings/gen-ui',
    titleKey: 'settings.genUi.title',
    icon: createElement(LayoutDashboard),
    groupKey: BUILTIN_TOOLS_GROUP_KEY
  },
  {
    route: '/settings/websearch',
    titleKey: 'settings.tool.websearch.title',
    icon: createElement(Search),
    groupKey: BUILTIN_TOOLS_GROUP_KEY
  },
  {
    route: '/settings/file-processing',
    titleKey: 'settings.tool.file_processing.features.document_to_markdown.title',
    icon: createElement(FileText),
    groupKey: BUILTIN_TOOLS_GROUP_KEY
  },
  {
    route: '/settings/ocr',
    titleKey: 'settings.tool.file_processing.features.image_to_text.title',
    icon: createElement(ScanText),
    groupKey: BUILTIN_TOOLS_GROUP_KEY
  },
  {
    route: '/settings/dependencies',
    titleKey: 'settings.dependencies.title',
    icon: createElement(Terminal),
    groupKey: BUILTIN_TOOLS_GROUP_KEY
  },
  {
    route: '/settings/general',
    titleKey: 'settings.general.common.title',
    icon: createElement(Settings2),
    groupKey: 'settings.menuGroups.personal'
  },
  {
    route: '/settings/appearance',
    titleKey: 'settings.appearance.title',
    icon: createElement(Palette),
    groupKey: 'settings.menuGroups.personal'
  },
  {
    route: '/settings/notifications',
    titleKey: 'settings.notification.title',
    icon: createElement(Bell),
    groupKey: 'settings.menuGroups.personal'
  },
  {
    route: '/settings/voice',
    titleKey: 'settings.voice.title',
    icon: createElement(AudioLines),
    groupKey: 'settings.menuGroups.personal'
  },
  {
    route: '/settings/data',
    titleKey: 'settings.data.title',
    icon: createElement(HardDrive),
    groupKey: 'settings.menuGroups.personal'
  },
  {
    route: '/settings/archive',
    titleKey: 'settings.data.trash.title',
    icon: createElement(Archive),
    groupKey: 'settings.menuGroups.personal'
  },
  {
    route: '/settings/usage',
    titleKey: 'settings.usage.title',
    icon: createElement(Activity),
    groupKey: 'settings.menuGroups.personal'
  },
  {
    route: '/settings/channels',
    titleKey: 'settings.channels.title',
    icon: createElement(Radio),
    groupKey: 'settings.menuGroups.automation'
  },
  {
    route: '/settings/device-connections',
    titleKey: 'deviceConnections.title',
    icon: createElement(MonitorSmartphone),
    groupKey: 'settings.menuGroups.automation'
  },
  {
    route: '/settings/shortcut',
    titleKey: 'settings.shortcuts.title',
    icon: createElement(Command),
    groupKey: 'settings.menuGroups.automation'
  },
  {
    route: '/settings/quick-assistant',
    titleKey: 'settings.quickAssistant.title',
    icon: createElement(PictureInPicture2),
    groupKey: 'settings.menuGroups.automation'
  },
  {
    route: '/settings/selection-assistant',
    titleKey: 'selection.name',
    icon: createElement(TextCursorInput),
    groupKey: 'settings.menuGroups.automation'
  },
  {
    route: '/settings/screenshot',
    titleKey: 'settings.screenshot.title',
    icon: createElement(Crop),
    groupKey: 'settings.menuGroups.automation'
  },
  {
    route: '/settings/labs',
    titleKey: 'settings.labs.title',
    icon: createElement(FlaskConical),
    groupKey: 'settings.menuGroups.other'
  },
  {
    route: '/settings/about',
    titleKey: 'settings.about.label',
    icon: createElement(Info),
    groupKey: 'settings.menuGroups.other'
  }
]

export const ADVANCED_GROUP_KEY = 'settings.menuGroups.advanced'

/** Zhishu build: the skills and MCP tools the user has, managed next to the site's skill square. */
const ZHISHU_SKILLS_ENTRY: SettingsMenuEntry = {
  route: '/app/marketplace/skills',
  titleKey: 'settings.skills.title',
  icon: createElement(ToolCase)
}
const ZHISHU_MCP_ENTRY: SettingsMenuEntry = {
  route: '/app/marketplace/mcp',
  titleKey: 'agent.settings.toolsMcp.mcp.tab',
  icon: createElement(McpLogo, { width: 16, height: 16, className: 'text-foreground' })
}

/**
 * Zhishu build: the profile (avatar and nickname) sits on the account page; pages most users never open fold into one
 * 「高级」 entry at the end.
 */
const ZHISHU_HIDDEN_ROUTES = new Set(['/settings/profile'])
const ZHISHU_ADVANCED_ROUTES = new Set([
  '/settings/local-models',
  ZHISHU_MCP_ENTRY.route,
  '/settings/prompts',
  '/settings/computer-use',
  '/settings/browser',
  '/settings/gen-ui',
  '/settings/websearch',
  '/settings/file-processing',
  '/settings/ocr',
  '/settings/voice',
  '/settings/usage',
  '/settings/channels',
  '/settings/shortcut',
  '/settings/quick-assistant',
  '/settings/screenshot',
  '/settings/dependencies',
  '/settings/labs'
])

function buildZhishuMenu(): SettingsMenuEntry[] {
  const entries = SETTINGS_MENU_ENTRIES.flatMap((entry) => {
    if (ZHISHU_HIDDEN_ROUTES.has(entry.route)) return []
    if (entry.route === '/settings/model') return [entry, ZHISHU_SKILLS_ENTRY]
    if (entry.route === '/settings/local-models') return [entry, ZHISHU_MCP_ENTRY]
    return [entry]
  })
  return [
    ...entries.filter((entry) => !ZHISHU_ADVANCED_ROUTES.has(entry.route)),
    ...entries
      .filter((entry) => ZHISHU_ADVANCED_ROUTES.has(entry.route))
      .map((entry) => ({ ...entry, groupKey: ADVANCED_GROUP_KEY }))
  ]
}

export const settingsMenu: readonly SettingsMenuEntry[] = isZhishuManaged() ? buildZhishuMenu() : SETTINGS_MENU_ENTRIES
