import { Copy, Download, ImagePlus, RefreshCw } from 'lucide-react'
import mime from 'mime'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'
import { loggerService } from '@logger'
import { toast } from '@renderer/services/toast'
import type { FileMetadata } from '@renderer/types/file'
import { removeSpecialCharactersForFileName } from '@renderer/utils/file'
import { blobToDataUrl, convertImageToPng, copyImageToClipboard, getImageBlobFromSource } from '@renderer/utils/image'

import { isSvgPaintingFile } from '../utils/paintingSvgFile'

const logger = loggerService.withContext('paintings/ZhishuPaintingActions')

/** The saved file is named after the start of the prompt, so it can be told apart in a folder. */
const NAME_LENGTH = 24

interface ZhishuPaintingActionsProps {
  file: FileMetadata
  imageUrl: string
  prompt: string
  /** Another run is under way, here or for another painting. */
  busy: boolean
  onEdit: () => void
  /** Left out while the prompt or model no longer match this picture. */
  onAgain?: () => void
  /** What the next run costs, when the input box that says so is folded away. */
  cost?: ReactNode
}

/** Zhishu build: what people do with a finished picture, as labelled buttons under it. */
export default function ZhishuPaintingActions({
  file,
  imageUrl,
  prompt,
  busy,
  onEdit,
  onAgain,
  cost
}: ZhishuPaintingActionsProps) {
  const { t } = useTranslation()

  const save = async () => {
    try {
      const start = Array.from(prompt.trim()).slice(0, NAME_LENGTH).join('')
      const name = removeSpecialCharactersForFileName(start) || 'image'
      const blob = await getImageBlobFromSource(imageUrl)
      const extension = blob.type.startsWith('image/') ? mime.getExtension(blob.type) : null
      const saved =
        extension && blob.type !== 'image/png'
          ? await window.api.file.save(`${name}.${extension}`, new Uint8Array(await blob.arrayBuffer()), {
              filters: [{ name: extension === 'jpg' ? 'JPEG' : extension.toUpperCase(), extensions: [extension] }]
            })
          : await window.api.file.saveImage(name, await blobToDataUrl(extension ? blob : await convertImageToPng(blob)))
      if (saved) toast.success(t('common.saved'))
    } catch (error) {
      logger.error('Failed to save painting', error as Error)
      toast.error(t('common.save_failed'))
    }
  }

  const copy = async () => {
    try {
      await copyImageToClipboard(imageUrl)
      toast.success(t('message.copy.success'))
    } catch (error) {
      logger.error('Failed to copy painting', error as Error)
      toast.error(t('message.copy.failed'))
    }
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => void save()}>
        <Download className="size-3.5" aria-hidden />
        {t('zhishu.paintings.save')}
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>
        <Copy className="size-3.5" aria-hidden />
        {t('zhishu.paintings.copy')}
      </Button>
      {/* The image models take no SVG as a reference. */}
      {!isSvgPaintingFile(file) && (
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onEdit}>
          <ImagePlus className="size-3.5" aria-hidden />
          {t('zhishu.paintings.edit')}
        </Button>
      )}
      {onAgain && (
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onAgain}>
          <RefreshCw className="size-3.5" aria-hidden />
          {t('zhishu.paintings.again')}
        </Button>
      )}
      {cost}
    </>
  )
}
