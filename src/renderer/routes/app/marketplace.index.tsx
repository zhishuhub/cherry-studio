import { createFileRoute } from '@tanstack/react-router'
import * as z from 'zod'

import MarketplacePage from '@renderer/pages/marketplace/MarketplacePage'
import ZhishuSkillSquare from '@renderer/pages/marketplace/ZhishuSkillSquare'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

export const Route = createFileRoute('/app/marketplace/')({
  validateSearch: z.object({
    mcpView: z.enum(['curated', 'sources']).optional(),
    mcpProvider: z.enum(['bailian', 'modelscope']).optional(),
    source: z.string().optional(),
    type: z.enum(['all', 'skill', 'agent', 'mcp']).optional()
  }),
  // The Zhishu build shows the site's skill square instead of the upstream marketplace.
  component: isZhishuManaged() ? ZhishuSkillSquare : MarketplacePage
})
