import { type Dispatch, type SetStateAction, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { loggerService } from '@logger'
import { toast } from '@renderer/services/toast'
import { type ComposerAttachment, toComposerAttachments } from '@renderer/utils/message/composerAttachment'
import { FILE_TYPE } from '@shared/types/file'
import { imageExts } from '@shared/utils/file'

const logger = loggerService.withContext('paintings/useZhishuPhotoRequest')

/**
 * Zhishu build: an idea that works on the user's own picture opens the file picker by itself; nobody finds the add
 * button from a hint. The page counts `request` up; the attachments live in the input box, so it does the picking here.
 */
export function useZhishuPhotoRequest(
  request: number | undefined,
  files: readonly ComposerAttachment[],
  setFiles: Dispatch<SetStateAction<ComposerAttachment[]>>
): void {
  const { t } = useTranslation()
  // An input box mounted later must not replay an earlier request.
  const handledRef = useRef(request)
  const hasPhotoRef = useRef(false)
  hasPhotoRef.current = files.some((file) => file.type === FILE_TYPE.IMAGE)

  useEffect(() => {
    if (!request || request === handledRef.current) return
    handledRef.current = request
    if (hasPhotoRef.current) return
    void window.api.file
      .select({
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Images', extensions: imageExts.map((ext) => ext.replace(/^\./, '')) }]
      })
      .then((picked) => {
        if (picked?.length) setFiles((current) => [...current, ...toComposerAttachments(picked)])
        else toast.info(t('zhishu.paintings.ideas.photo_missing'))
      })
      .catch((error) => logger.error('Failed to pick a photo for an idea', error as Error))
  }, [request, setFiles, t])
}
