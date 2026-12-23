import { createFileRoute } from '@tanstack/react-router'

import { ExtensionsLayout } from '@renderer/pages/extensions/ExtensionsLayout'
import { leaveZhishuHiddenRoute } from '@renderer/services/zhishuHiddenRoute'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

/** The only pages under here the Zhishu build shows: the site's skill square, installed skills and MCP tools. */
const ZHISHU_PAGES = /^\/app\/marketplace(\/(skills|mcp)(\/.*)?)?\/?$/

export const Route = createFileRoute('/app/marketplace')({
  beforeLoad: ({ location, preload }) => {
    if (isZhishuManaged() && !ZHISHU_PAGES.test(location.pathname)) leaveZhishuHiddenRoute('/app/launchpad', preload)
  },
  component: ExtensionsLayout
})
