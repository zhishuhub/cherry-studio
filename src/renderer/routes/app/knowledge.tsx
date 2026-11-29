import { createFileRoute, redirect } from '@tanstack/react-router'
import { useCallback } from 'react'

import KnowledgePage from '@renderer/pages/knowledge/KnowledgePage'
import { parseKnowledgeRouteSearch } from '@renderer/pages/knowledge/routeSearch'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

export const Route = createFileRoute('/app/knowledge')({
  validateSearch: (search) => parseKnowledgeRouteSearch(search),
  // The Zhishu build hides the knowledge base.
  beforeLoad: () => {
    if (isZhishuManaged()) throw redirect({ to: '/app/launchpad' })
  },
  component: KnowledgeRoute
})

function KnowledgeRoute() {
  const { baseId } = Route.useSearch()
  const navigate = Route.useNavigate()
  const handleBaseIdChange = useCallback(
    (nextBaseId?: string) => void navigate({ search: nextBaseId ? { baseId: nextBaseId } : {}, replace: true }),
    [navigate]
  )
  return <KnowledgePage baseId={baseId} onBaseIdChange={handleBaseIdChange} />
}
