import type { InstalledSkill } from '@shared/data/types/agent'
import type { ZhishuSkillCard } from '@shared/ipc/schemas/zhishu'
import { type ZhishuSkillTarget, zhishuSkillTargets } from '@shared/utils/zhishuSkillCard'

/** What "Try now" on an installed card opens a task with: the card's main skill, or the tool it added. */
export type ZhishuTryTarget = { kind: 'skill'; skill: InstalledSkill } | { kind: 'mcp'; serverId: string }

function findInstalled(target: ZhishuSkillTarget, skills: readonly InstalledSkill[]): InstalledSkill | undefined {
  return (
    skills.find((skill) => skill.sourceUrl === target.sourceUrl) ??
    skills.find((skill) => skill.folderName === target.folderName)
  )
}

/** The installed skill to try a card with, or undefined while any of the card's skills is missing. */
export function installedCardSkill(
  card: ZhishuSkillCard,
  skills: readonly InstalledSkill[]
): InstalledSkill | undefined {
  const targets = zhishuSkillTargets(card)
  if (!targets.every((target) => findInstalled(target, skills))) return undefined
  // A pack is named after its lead skill first (`short-drama、short-drama- 开头的技能`), wherever the site lists it.
  const lead = card.configuration_name.split('、')[0].trim()
  const target = targets.find(({ folderName }) => folderName === lead) ?? targets[0]
  return target && findInstalled(target, skills)
}
