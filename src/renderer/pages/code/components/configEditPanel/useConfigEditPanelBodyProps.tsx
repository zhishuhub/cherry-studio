import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { resolveProviderIconRef, useIcon } from '@cherrystudio/ui/icons'
import { CherryCloudModelSelector as ModelSelector } from '@renderer/components/cherryCloud/CherryCloudModelSelector'
import { useCloseBeforeAction } from '@renderer/hooks/useCloseBeforeAction'
import { getProviderDisplayName, useProviderApiKeys } from '@renderer/hooks/useProvider'
import { useTheme } from '@renderer/hooks/useTheme'
import { useZhishuToolKey } from '@renderer/hooks/useZhishuToolKey'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import { createUniqueModelId, parseUniqueModelId } from '@shared/data/types/model'
import type { ApiKeyEntry } from '@shared/data/types/provider'
import { CodeCli, isApiGatewayProviderId } from '@shared/types/codeCli'

import type { ConfigEditDialogBodyProps } from './ConfigEditDialogBody'
import { ModelSelectorTrigger } from './ModelSelectorTrigger'
import { renderClaudeDetailedModelSlot, renderToolFields } from './toolFieldRenderer'
import { ConfigSelect, withCurrentOption } from './tools/ConfigFieldPrimitives'
import type { ConfigEditPanelProps } from './types'
import { useConfigDraftController } from './useConfigDraftController'

export function useConfigEditPanelBodyProps({
  open = true,
  onClose,
  cliTool,
  provider,
  providerConfig,
  isCurrentProvider,
  modelFilter,
  gateway,
  gatewayModels,
  isGatewayModelsLoading,
  onSubmit
}: ConfigEditPanelProps): ConfigEditDialogBodyProps {
  const { t } = useTranslation()
  const { theme } = useTheme()
  const { data: apiKeysData } = useProviderApiKeys(provider.id)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const providerName = getProviderDisplayName(provider)
  const providerIcon = useIcon(resolveProviderIconRef(provider.id))
  const onSettingsNavigate = useCloseBeforeAction(onClose)
  const isGateway = isApiGatewayProviderId(provider.id)
  const zhishu = useZhishuToolKey(cliTool, provider.id)

  // The gateway id has no DataApi api-keys record (the query 404s); feed the gateway secret directly
  // so the managed/foreign match resolves against the real key and the initial-load gate isn't stalled.
  // The Zhishu build likewise matches against the per-tool key its configs are written with.
  const apiKeys: ApiKeyEntry[] | undefined = isGateway
    ? gateway?.apiKey
      ? [{ id: 'gateway', key: gateway.apiKey, isEnabled: true }]
      : []
    : zhishu.applies
      ? zhishu.toolKey
        ? [{ id: 'zhishu-tool', key: zhishu.toolKey.apiKey, isEnabled: true }]
        : zhishu.failed
          ? []
          : undefined
      : apiKeysData?.keys
  const modelsById = isGateway ? gatewayModels : undefined
  const zhishuToolModelOptions = (zhishu.toolKey?.models ?? []).map((model) => ({ value: model, label: model }))

  const {
    draft,
    claudeModelMode,
    isForeignDraft,
    submitting,
    canSave,
    onModelSelect,
    onConfigChange,
    onClaudeModelModeChange,
    onCliConfigFilesChange,
    onSubmit: submitDraft
  } = useConfigDraftController({
    onClose,
    cliTool,
    provider,
    providerConfig,
    isCurrentProvider,
    apiKeys,
    gateway,
    models: modelsById,
    isModelsLoading: isGateway && isGatewayModelsLoading,
    onSubmit
  })
  const draftRawModelId = draft.modelId ? parseUniqueModelId(draft.modelId).modelId : undefined

  const unknownCliConfigModelHint: ReactNode =
    isForeignDraft && draft.connection ? (
      <div className="rounded-lg border border-warning-border bg-warning-subtle px-3 py-2 text-warning-subtle-foreground">
        <div className="font-medium text-xs">{t('code.cli_config.unknown_provider')}</div>
        <div className="mt-1 truncate font-mono text-[11px]">
          {draft.connection.model || t('code.cli_config.unknown_model')}
        </div>
      </div>
    ) : null

  const modelSlot: ReactNode = (
    <>
      {unknownCliConfigModelHint}
      {unknownCliConfigModelHint && <div className="h-2" />}
      {zhishu.applies ? (
        // The tool key's own group, which can hold models the account's synced list lacks.
        <ConfigSelect
          ariaLabel={t('code.model_selection')}
          value={draftRawModelId}
          placeholder={t('settings.models.empty')}
          options={withCurrentOption(zhishuToolModelOptions, draftRawModelId)}
          onChange={(model) => onModelSelect(model ? createUniqueModelId(provider.id, model) : undefined)}
        />
      ) : (
        <ModelSelector
          showSubscriptionOffers={false}
          includeAgentOnlyModels
          multiple={false}
          selectionType="id"
          value={draft.modelId}
          onSelect={onModelSelect}
          filter={modelFilter}
          showTagFilter
          onSettingsNavigate={onSettingsNavigate}
          trigger={
            <ModelSelectorTrigger
              aria-label={t('code.model_selection')}
              value={draft.modelId}
              placeholder={t('settings.models.empty')}
            />
          }
        />
      )}
    </>
  )

  const isClaudeTool = cliTool === CodeCli.CLAUDE_CODE
  const claudeDetailedModelSlot = isClaudeTool
    ? renderClaudeDetailedModelSlot({
        hint: unknownCliConfigModelHint,
        config: draft.config,
        onChange: onConfigChange,
        providerId: provider.id,
        modelFilter,
        onSettingsNavigate,
        gatewayModels: modelsById,
        toolModelOptions: zhishu.applies ? zhishuToolModelOptions : undefined
      })
    : null
  const modelSectionSlot = isClaudeTool && claudeModelMode === 'detailed' ? claudeDetailedModelSlot : modelSlot
  // A foreign draft belongs to another provider/tool; tool-field edits would
  // rewrite that file in place, so lock them until the user picks a model
  // (which flips the draft back to managed). Raw-file editing stays open.
  const lockForeignFields = (fields: ReactNode): ReactNode =>
    fields && isForeignDraft ? (
      <fieldset disabled className="min-w-0 opacity-60">
        {fields}
      </fieldset>
    ) : (
      fields
    )
  const advancedFields = lockForeignFields(
    renderToolFields({
      cliTool,
      config: draft.config,
      onChange: onConfigChange,
      section: 'advanced',
      providerId: provider.id,
      modelFilter
    })
  )
  const toolFields = lockForeignFields(
    renderToolFields({
      cliTool,
      config: draft.config,
      onChange: onConfigChange,
      section: 'basic',
      providerId: provider.id,
      modelFilter
    })
  )
  const hasAdvancedSection = !!advancedFields || draft.files.length > 0

  return {
    open,
    onClose,
    provider,
    providerName,
    providerIcon,
    // The Zhishu build has no provider settings to open: its one provider is the signed-in account.
    providerSettingsPath: isZhishuManaged()
      ? undefined
      : isGateway
        ? '/settings/api-gateway'
        : `/settings/provider?id=${provider.id}`,
    theme,
    isClaudeTool,
    claudeModelMode,
    onClaudeModelModeChange,
    modelSectionSlot,
    toolFields,
    advancedFields,
    hasAdvancedSection,
    advancedOpen,
    onAdvancedToggle: () => setAdvancedOpen((o) => !o),
    files: draft.files,
    error: draft.error,
    onFilesChange: onCliConfigFilesChange,
    submitting,
    canSave,
    onSubmit: submitDraft
  }
}
