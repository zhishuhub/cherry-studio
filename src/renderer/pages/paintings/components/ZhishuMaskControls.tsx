import { Brush } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'

/** The painted area in red over the image's tile. */
export function ZhishuMaskOverlay({ maskDataUrl }: { maskDataUrl: string }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-0 bg-red-500/60"
      style={{
        maskImage: `url("${maskDataUrl}")`,
        maskMode: 'luminance',
        maskPosition: 'center',
        maskRepeat: 'no-repeat',
        maskSize: 'cover'
      }}
    />
  )
}

/** Beginners do not find the brush inside the image preview, so the Zhishu build shows it next to the images. */
export function ZhishuMaskControls({
  hasMask,
  onEdit,
  onClear
}: {
  hasMask: boolean
  onEdit: () => void
  onClear?: () => void
}) {
  const { t } = useTranslation()
  return (
    <span className="flex shrink-0 items-center gap-1 self-center">
      <Button type="button" variant="outline" size="sm" onClick={onEdit}>
        <Brush className="size-3.5" aria-hidden />
        {t(hasMask ? 'zhishu.paintings.mask_again' : 'paintings.mask.edit')}
      </Button>
      {hasMask && onClear && (
        <Button type="button" variant="ghost" size="sm" onClick={onClear}>
          {t('paintings.mask.clear')}
        </Button>
      )}
    </span>
  )
}
