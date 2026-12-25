import { ArrowRight, Check, Copy, Download, ExternalLink, Loader2, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'

import { Badge, Button, Dialog, Input, ScrollArea } from '@cherrystudio/ui'
import { dataApiService } from '@data/DataApiService'
import { loggerService } from '@logger'
import { requestComposerPrefill } from '@renderer/components/composer/variants/shared/useComposerPrefill'
import { McpLogo } from '@renderer/components/icons/SvgIcon'
import { ResourceCatalogSearchInput } from '@renderer/components/resourceCatalog/ResourceCatalogSearchInput'
import { useMcpServers } from '@renderer/hooks/useMcpServer'
import { useSkillLauncher } from '@renderer/hooks/useSkillLauncher'
import { useInstalledSkills, useSkillInstall } from '@renderer/hooks/useSkills'
import { ipcApi } from '@renderer/ipc'
import { openRoute } from '@renderer/services/mainWindowNavigation'
import { toast } from '@renderer/services/toast'
import { openExternalWebsite } from '@renderer/services/website'
import { rememberZhishuSkillExample } from '@renderer/services/zhishuSkillExample'
import { buildAgentSessionTopicId } from '@shared/ai/agentSessionTopic'
import { BUILTIN_AGENT_ROLE } from '@shared/ai/builtinAgent'
import type { InstalledSkill } from '@shared/data/types/agent'
import type { ZhishuSkillCard } from '@shared/ipc/schemas/zhishu'
import { zhishuSkillTargets } from '@shared/utils/zhishuSkillCard'

import {
  MarketplaceCard,
  MarketplaceCategoryFilter,
  MarketplaceDetailBody,
  MarketplaceDetailContent,
  MarketplaceDetailFooter,
  MarketplaceDetailHeader,
  MarketplaceDetailProperties,
  MarketplaceGrid,
  MarketplaceLoadState
} from './MarketplaceComponents'
import { buildMcpServer, fillInputs, mcpServerTemplate, missingInputs } from './zhishuSkillInstall'
import { installedCardSkill, type ZhishuTryTarget } from './zhishuSkillTry'

const logger = loggerService.withContext('ZhishuSkillSquare')

/** Agents only see MCP servers they list, so 智枢助手 gets each tool from the skill square right away. */
async function addToZhishuAssistant(serverId: string) {
  try {
    const { items } = await dataApiService.get('/agents', {
      query: { builtinRole: BUILTIN_AGENT_ROLE.ASSISTANT, limit: 1 }
    })
    const assistant = items[0]
    if (!assistant || assistant.mcps?.includes(serverId)) return
    await dataApiService.patch(`/agents/${assistant.id}`, { body: { mcps: [...(assistant.mcps ?? []), serverId] } })
  } catch (error) {
    // The tool is installed either way; the user can still add it in the agent's settings.
    logger.warn('Adding an MCP tool to the built-in assistant failed', error as Error)
  }
}

/** The Zhishu site's skill square: Skills and MCP tools reviewed by the site, installed into this app. */
export default function ZhishuSkillSquare() {
  const { t } = useTranslation()
  const catalog = useSWR('zhishu/skill-catalog', () => ipcApi.request('zhishu.get_skill_catalog'))
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [selected, setSelected] = useState<ZhishuSkillCard | null>(null)
  const { skills } = useInstalledSkills()
  const { mcpServers } = useMcpServers()
  const launchSkill = useSkillLauncher()

  const categoryNames = useMemo(
    () => new Map((catalog.data?.categories ?? []).map(({ id, name }) => [id, name])),
    [catalog.data]
  )
  const cards = useMemo(() => {
    const text = query.trim().toLowerCase()
    return (catalog.data?.cards ?? []).filter(
      (card) =>
        (!category || card.category === category) &&
        (!text ||
          [card.title, card.summary, card.highlight ?? '', ...(card.tags ?? [])].some((value) =>
            value.toLowerCase().includes(text)
          ))
    )
  }, [catalog.data, category, query])

  /** What to try an installed card with; undefined while it is not installed. */
  const tryTargetOf = (card: ZhishuSkillCard): ZhishuTryTarget | undefined => {
    if (card.kind === 'mcp') {
      const server = mcpServers.find(({ name }) => name === card.configuration_name)
      return server && { kind: 'mcp', serverId: server.id }
    }
    const skill = installedCardSkill(card, skills)
    return skill && { kind: 'skill', skill }
  }

  // Opens a new task with the card's example typed in; the user sends it, so a try never spends money by itself.
  const tryCard = async (card: ZhishuSkillCard, target: ZhishuTryTarget) => {
    setSelected(null)
    if (target.kind === 'skill') {
      rememberZhishuSkillExample(target.skill.id, card.example)
      await launchSkill(target.skill)
      return
    }
    try {
      const { sessionId } = await ipcApi.request('ai.agent.assistant_session.create', {})
      await addToZhishuAssistant(target.serverId)
      const example = card.example?.trim()
      if (example) requestComposerPrefill(buildAgentSessionTopicId(sessionId), example)
      openRoute('/app/agents', { sessionId })
    } catch (error) {
      logger.error('Opening a task to try an MCP tool failed', error as Error, { cardId: card.id })
      toast.error(t('settings.skills.launchFailed', { name: card.title }))
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-background" data-testid="zhishu-skill-square">
      <main className="@container flex min-h-0 w-full flex-1 flex-col px-4 pt-4">
        <ResourceCatalogSearchInput
          value={query}
          onValueChange={setQuery}
          placeholder={t('zhishu.skills.search')}
          aria-label={t('zhishu.skills.search')}
          className="mb-3 shrink-0 [&_input]:h-10 [&_input]:rounded-xl"
        />
        <MarketplaceCategoryFilter
          categories={(catalog.data?.categories ?? []).map(({ id }) => id)}
          category={category}
          onCategoryChange={setCategory}
          categoryLabel={(id) => categoryNames.get(id) ?? id}
          className="mb-3 flex-none pr-4"
        />
        <ScrollArea className="min-h-0 flex-1" contentProps={{ className: 'pr-4 pb-4' }}>
          <MarketplaceLoadState
            loading={catalog.isLoading}
            error={catalog.error}
            empty={!catalog.isLoading && !catalog.error && cards.length === 0}
            retry={() => catalog.mutate()}
          />
          <MarketplaceGrid
            items={cards}
            renderItem={(card) => (
              <MarketplaceCard
                name={card.title}
                description={card.highlight || card.summary}
                icon={<CardIcon card={card} />}
                onOpen={() => setSelected(card)}
                action={tryTargetOf(card) ? <Check className="size-4 shrink-0 text-muted-foreground" /> : null}>
                <CardBadges card={card} />
              </MarketplaceCard>
            )}
          />
        </ScrollArea>
      </main>
      {selected ? (
        <ZhishuSkillDetail
          card={selected}
          categoryName={categoryNames.get(selected.category) ?? selected.category}
          tryTarget={tryTargetOf(selected)}
          onTry={(target) => void tryCard(selected, target)}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </div>
  )
}

function CardIcon({ card, large = false }: { card: ZhishuSkillCard; large?: boolean }) {
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-xl bg-background-subtle text-muted-foreground ${
        large ? 'size-12' : 'size-10'
      }`}>
      {card.kind === 'mcp' ? <McpLogo width={20} height={20} /> : <Sparkles className="size-5" strokeWidth={1.5} />}
    </div>
  )
}

function CardBadges({ card }: { card: ZhishuSkillCard }) {
  const { t } = useTranslation()
  if (!card.is_new && !card.is_hot) return null
  return (
    <div className="mt-1 flex gap-1">
      {card.is_hot ? <Badge variant="secondary">{t('zhishu.skills.hot')}</Badge> : null}
      {card.is_new ? <Badge variant="secondary">{t('zhishu.skills.new')}</Badge> : null}
    </div>
  )
}

function ZhishuSkillDetail({
  card,
  categoryName,
  tryTarget,
  onTry,
  onClose
}: {
  card: ZhishuSkillCard
  categoryName: string
  /** Set once the card is installed. */
  tryTarget: ZhishuTryTarget | undefined
  onTry: (target: ZhishuTryTarget) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [values, setValues] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const { install } = useSkillInstall()
  const { addMcpServer } = useMcpServers()
  const skillTargets = useMemo(() => zhishuSkillTargets(card), [card])
  const [keyLoading, setKeyLoading] = useState(false)
  const mcpTemplate = useMemo(() => mcpServerTemplate(card), [card])
  const inputs = card.inputs ?? []
  const minutes =
    card.estimated_minutes_min && card.estimated_minutes_max
      ? t('zhishu.skills.minutes', { min: card.estimated_minutes_min, max: card.estimated_minutes_max })
      : ''

  const runInstall = async () => {
    const missing = missingInputs(inputs, values)
    if (missing.length) {
      toast.error(t('zhishu.skills.required_missing', { fields: missing.join(', ') }))
      return
    }
    setBusy(true)
    try {
      let target: ZhishuTryTarget | undefined
      if (skillTargets.length) {
        const newSkills: InstalledSkill[] = []
        for (const { installSource } of skillTargets) {
          const { skill, error } = await install(installSource)
          if (error) throw new Error(error)
          if (skill) newSkills.push(skill)
        }
        const skill = installedCardSkill(card, newSkills) ?? newSkills[0]
        if (skill) target = { kind: 'skill', skill }
      } else if (mcpTemplate) {
        const server = await addMcpServer(buildMcpServer(mcpTemplate, values))
        await addToZhishuAssistant(server.id)
        target = { kind: 'mcp', serverId: server.id }
      }
      void ipcApi.request('zhishu.report_skill_install', { id: card.id }).catch(() => undefined)
      const installed = target
      // The user may have closed the dialog while waiting, so the message offers the try as well.
      toast.success({
        title: t('zhishu.skills.install_success', { name: card.title }),
        action: installed && { label: t('zhishu.skills.try_now'), onClick: () => onTry(installed) },
        timeout: 8000
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      toast.error(t('zhishu.skills.install_failed', { message }))
    } finally {
      setBusy(false)
    }
  }

  // Image skills need a key for the site's image models; the site creates one per account.
  const fillImageKey = async (token: string) => {
    setKeyLoading(true)
    try {
      const { apiKey } = await ipcApi.request('zhishu.get_image_key')
      setValues((current) => ({ ...current, [token]: apiKey }))
    } catch {
      toast.error(t('zhishu.skills.image_key_failed'))
    } finally {
      setKeyLoading(false)
    }
  }

  const copyPrompt = async () => {
    await navigator.clipboard.writeText(fillInputs(card.install_prompt, inputs, values))
    void ipcApi.request('zhishu.report_skill_install', { id: card.id }).catch(() => undefined)
    toast.success(t('zhishu.skills.copied'))
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <MarketplaceDetailContent>
        <MarketplaceDetailHeader
          name={card.title}
          description={card.summary}
          type={t(card.kind === 'mcp' ? 'marketplace.type.mcp' : 'marketplace.type.skill')}
          icon={<CardIcon card={card} large />}>
          {card.highlight ? <p className="mt-1 text-muted-foreground text-xs">{card.highlight}</p> : null}
        </MarketplaceDetailHeader>
        <MarketplaceDetailBody>
          <MarketplaceDetailProperties
            items={[
              { label: t('marketplace.category'), value: categoryName },
              { label: t('zhishu.skills.source'), value: card.source_owner ?? '' },
              { label: t('zhishu.skills.license'), value: card.license ?? '' },
              { label: t('zhishu.skills.estimate'), value: minutes }
            ]}
          />
          <p className="whitespace-pre-wrap break-words text-muted-foreground text-sm leading-6">{card.summary}</p>
          <DetailSection title={t('zhishu.skills.necessity')} text={card.necessity} />
          <DetailSection
            title={t('zhishu.skills.example')}
            text={card.example}
            hint={card.kind === 'skill' ? t('zhishu.skills.agent_only') : undefined}
          />
          <DetailSection title={t('zhishu.skills.prerequisite')} text={card.prerequisite} />
          {inputs.length && !tryTarget ? (
            <div className="space-y-3">
              {inputs.map((input) => (
                <label key={input.token} className="block space-y-1 text-sm">
                  <span className="font-medium">
                    {input.label}
                    {input.required ? ' *' : ''}
                  </span>
                  <div className="flex gap-2">
                    <Input
                      type={input.secret ? 'password' : 'text'}
                      value={values[input.token] ?? ''}
                      placeholder={input.placeholder ?? ''}
                      onChange={(event) => setValues((current) => ({ ...current, [input.token]: event.target.value }))}
                    />
                    {input.auto_provision === 'image-key' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        loading={keyLoading}
                        onClick={() => void fillImageKey(input.token)}>
                        {t('zhishu.skills.get_image_key')}
                      </Button>
                    ) : null}
                  </div>
                  {input.help ? <span className="block text-muted-foreground text-xs">{input.help}</span> : null}
                </label>
              ))}
            </div>
          ) : null}
          {tryTarget || skillTargets.length || mcpTemplate ? null : (
            <p className="rounded-xl bg-background-subtle px-3 py-2 text-muted-foreground text-xs leading-5">
              {t('zhishu.skills.manual_hint')}
            </p>
          )}
        </MarketplaceDetailBody>
        <MarketplaceDetailFooter>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void openExternalWebsite(card.repo_url)}
            className="text-muted-foreground text-xs">
            <ExternalLink className="size-3.5" />
            {t('marketplace.view_source')}
          </Button>
          {tryTarget ? (
            <Button size="sm" onClick={() => onTry(tryTarget)}>
              <ArrowRight className="size-4" />
              {t('zhishu.skills.try_now')}
            </Button>
          ) : (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => void copyPrompt()}>
                <Copy className="size-4" />
                {t('zhishu.skills.copy_prompt')}
              </Button>
              {skillTargets.length || mcpTemplate ? (
                <Button size="sm" disabled={busy} aria-busy={busy} onClick={() => void runInstall()}>
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
                  {t(busy ? 'common.loading' : 'marketplace.install_now')}
                </Button>
              ) : null}
            </div>
          )}
        </MarketplaceDetailFooter>
      </MarketplaceDetailContent>
    </Dialog>
  )
}

function DetailSection({ title, text, hint }: { title: string; text?: string | null; hint?: string }) {
  if (!text?.trim()) return null
  return (
    <section className="space-y-1">
      <h3 className="font-medium text-sm">{title}</h3>
      <p className="whitespace-pre-wrap break-words text-muted-foreground text-sm leading-6">{text}</p>
      {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
    </section>
  )
}
