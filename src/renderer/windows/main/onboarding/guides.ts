import { extensionsNavGuide } from '@renderer/components/extensions/extensionsNavGuide'
import type { SpotlightOnboardingGuide } from '@renderer/components/onboarding'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

export const MAIN_WINDOW_ONBOARDING_GUIDES: readonly SpotlightOnboardingGuide[] = [
  extensionsNavGuide,
  {
    id: 'agent-project-overview',
    seenKey: 'ui.agent.project_overview_guide_seen',
    targetSelector: '[data-onboarding-target="agent-project-overview"]',
    // Zhishu: it would cover the task the moment a beginner has picked a folder.
    checkEligibility: async () => (isZhishuManaged() ? 'ineligible' : 'eligible'),
    titleKey: 'agent.right_pane.project_guide.title',
    descriptionKey: 'agent.right_pane.project_guide.description',
    actionKey: 'agent.right_pane.project_guide.action',
    placement: { side: 'bottom', align: 'end', sideOffset: 12 }
  }
]
