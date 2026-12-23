import { net } from 'electron'
import * as z from 'zod'

import { loggerService } from '@logger'
import { type ZhishuSkillCatalog, zhishuSkillCardSchema } from '@shared/ipc/schemas/zhishu'
import type { SkillSearchResult } from '@shared/types/skill'
import { zhishuSkillTargets } from '@shared/utils/zhishuSkillCard'

import { zhishuAccountService } from './ZhishuAccountService'

const logger = loggerService.withContext('zhishuSkillCatalog')

const CatalogResponseSchema = z.object({
  success: z.boolean(),
  message: z.string().nullish(),
  data: z
    .object({
      cards: z.array(z.unknown()).nullish(),
      categories: z.array(z.object({ id: z.string(), name: z.string() })).nullish()
    })
    .nullish()
})

/** The skill square of the signed-in site. It is public, so no key is sent. */
export async function getZhishuSkillCatalog(): Promise<ZhishuSkillCatalog> {
  const site = zhishuAccountService.getStatus().site
  const response = await net.fetch(`${site}/api/skill/catalog`, { signal: AbortSignal.timeout(15_000) })
  if (!response.ok) throw new Error(`Skill catalog request failed with HTTP ${response.status}`)
  const body = CatalogResponseSchema.parse(await response.json())
  if (!body.success) throw new Error(body.message || 'The site refused the skill catalog request')
  const cards = (body.data?.cards ?? []).flatMap((card) => {
    const parsed = zhishuSkillCardSchema.safeParse(card)
    return parsed.success ? [parsed.data] : []
  })
  return { cards, categories: body.data?.categories ?? [] }
}

/**
 * Skill search in this build: the skill square's installable skills whose card text holds any of the keywords.
 * A multi-skill card lists each folder.
 */
export async function searchZhishuSkills(query: string): Promise<SkillSearchResult[]> {
  const words = query
    .toLowerCase()
    .split(/[\s,，、]+/)
    .filter(Boolean)
  const { cards } = await getZhishuSkillCatalog()
  return cards.flatMap((card) => {
    const text = [card.title, card.summary, card.highlight ?? '', card.configuration_name, ...(card.tags ?? [])]
      .join(' ')
      .toLowerCase()
    if (words.length && !words.some((word) => text.includes(word))) return []
    const targets = zhishuSkillTargets(card)
    return targets.map((target) => ({
      slug: targets.length > 1 ? `${card.id}/${target.folderName}` : card.id,
      name: targets.length > 1 ? `${card.title} · ${target.folderName}` : card.title,
      description: card.summary,
      author: card.source_owner ?? null,
      stars: 0,
      downloads: 0,
      sourceRegistry: 'zhishu' as const,
      sourceUrl: target.sourceUrl,
      installSource: target.installSource
    }))
  })
}

export async function reportZhishuSkillInstall(id: string): Promise<void> {
  const site = zhishuAccountService.getStatus().site
  try {
    await net.fetch(`${site}/api/skill/hits`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ skill_id: id }),
      signal: AbortSignal.timeout(10_000)
    })
  } catch (error) {
    logger.warn('Reporting a skill install failed', error as Error)
  }
}
