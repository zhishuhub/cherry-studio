import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge, Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@cherrystudio/ui'
import { usePreference } from '@data/hooks/usePreference'
import { useZhishuBalance } from '@renderer/hooks/useZhishuBalance'
import { useZhishuImageModels } from '@renderer/hooks/useZhishuImageModels'
import { cn } from '@renderer/utils/style'
import { listZhishuImageModels, zhishuImageModelName, zhishuImageModelPayment } from '@renderer/utils/zhishuImageModels'
import { ZHISHU_PROVIDER_ID } from '@shared/data/presets/zhishu'
import { createUniqueModelId, isUniqueModelId, parseUniqueModelId } from '@shared/data/types/model'

interface ZhishuImageModelSelectProps {
  value: string | undefined
  onChange: (model: string) => void
  ariaLabel: string
  placeholder: string
  /** Sizes the trigger (and the retry button in its place). */
  className?: string
}

/**
 * Zhishu build: picks one of the site's image-group models by a name people can say, with at most one tag each: the
 * site's own default, how a run is paid while the account holds vouchers, or gone from the site.
 */
export function ZhishuImageModelSelect({
  value,
  onChange,
  ariaLabel,
  placeholder,
  className
}: ZhishuImageModelSelectProps) {
  const { t } = useTranslation()
  const { image, failed, retry } = useZhishuImageModels()
  const { balance } = useZhishuBalance()
  const options = useMemo(
    () => (image ? listZhishuImageModels(image.models, image.model, value) : value ? [value] : []),
    [image, value]
  )

  if (failed && !image) {
    return (
      <Button variant="outline" className={cn(className, 'justify-start font-normal')} onClick={retry}>
        <span className="truncate text-muted-foreground">{t('zhishu.paintings.models_failed')}</span>
      </Button>
    )
  }

  const tagOf = (model: string): string | undefined => {
    if (!image) return undefined
    if (!image.models.includes(model)) return t('zhishu.paintings.model_gone')
    if (model === image.model) return t('zhishu.paintings.model_recommended')
    const payment = zhishuImageModelPayment(balance.data, model)
    return payment && t(payment === 'vouchers' ? 'zhishu.paintings.model_vouchers' : 'zhishu.paintings.model_balance')
  }

  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={ariaLabel} className={className}>
        <SelectValue placeholder={placeholder}>
          {value && (
            <span className="min-w-0 truncate" title={value}>
              {zhishuImageModelName(value, t)}
            </span>
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((model) => {
          const tag = tagOf(model)
          return (
            <SelectItem key={model} value={model} title={model}>
              {zhishuImageModelName(model, t)}
              {tag && (
                <Badge variant="secondary" className="font-normal">
                  {tag}
                </Badge>
              )}
            </SelectItem>
          )
        })}
      </SelectContent>
    </Select>
  )
}

/** The default painting model row in Settings: the same picker over the saved preference. */
export function ZhishuDefaultImageModelSelect({ compact }: { compact?: boolean }) {
  const { t } = useTranslation()
  const [paintingModelId, setPaintingModelId] = usePreference('feature.paintings.default_model_id')
  const saved = isUniqueModelId(paintingModelId) ? parseUniqueModelId(paintingModelId) : undefined

  return (
    <ZhishuImageModelSelect
      value={saved?.providerId === ZHISHU_PROVIDER_ID ? saved.modelId : undefined}
      onChange={(modelId) => void setPaintingModelId(createUniqueModelId(ZHISHU_PROVIDER_ID, modelId))}
      ariaLabel={t('settings.models.painting_model')}
      placeholder={t('settings.models.empty')}
      className={cn('w-full min-w-0 flex-1 px-2.5', compact ? 'h-9' : 'h-7.5')}
    />
  )
}
