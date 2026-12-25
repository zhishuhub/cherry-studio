import {
  type Dispatch,
  lazy,
  type ReactNode,
  type SetStateAction,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'

import { dataApiService } from '@data/DataApiService'
import { loggerService } from '@logger'
import { popup } from '@renderer/services/popup'
import { toast } from '@renderer/services/toast'
import type { FileMetadata } from '@renderer/types/file'
import { zhishuImageModelName } from '@renderer/utils/zhishuImageModels'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

import type { ArtboardProps } from '../components/Artboard'
import ZhishuPaintingActions from '../components/ZhishuPaintingActions'
import ZhishuPaintingFailed from '../components/ZhishuPaintingFailed'
import ZhishuPaintingWait, { forgetZhishuPaintingWait } from '../components/ZhishuPaintingWait'
import { setZhishuPaintingOnScreen } from '../errors/zhishuPaintingFailure'
import { finiteNumberOr } from '../form/fieldValue'
import { createDefaultPainting } from '../model/paintingPipeline'
import type { PaintingData } from '../model/types/paintingData'
import { isOwnPaintingPrompt, ZHISHU_PAINTING_IDEAS, type ZhishuPaintingIdea } from '../utils/zhishuPaintingIdeas'
import type { MaterializeInputs } from './usePaintingGenerationSubmit'

// Loaded on demand, as in the input box.
const ZhishuImageCreditHint = lazy(() => import('../components/ZhishuImageCreditHint'))

const logger = loggerService.withContext('paintings/useZhishuPaintingPage')

interface UseZhishuPaintingPageInput {
  /** The painting on the canvas, with its live generation state. */
  painting: PaintingData
  /** What the picture on the canvas was drawn with. */
  outputModel: ArtboardProps['outputModel']
  historyItems: readonly PaintingData[]
  templates: readonly { prompt: string }[]
  /** The painting page is the tab in front. */
  active: boolean
  generating: boolean
  submitting: boolean
  /** The input box is folded away after a run. */
  dockCollapsed: boolean
  focusPrompt: (() => boolean) | undefined
  submit: (materialize: MaterializeInputs) => Promise<void>
  saveCurrent: () => Promise<boolean>
  setCurrentPainting: Dispatch<SetStateAction<PaintingData>>
}

/**
 * Everything the Zhishu build adds to the painting page, so the page itself only passes it on: labelled buttons under a
 * finished picture, how long a run has been going, why one failed, and ideas that fill the input box. Outside the
 * Zhishu build the canvas gets nothing extra and a template fills the box as before.
 */
export function useZhishuPaintingPage({
  painting,
  outputModel,
  historyItems,
  templates,
  active,
  generating,
  submitting,
  dockCollapsed,
  focusPrompt,
  submit,
  saveCurrent,
  setCurrentPainting
}: UseZhishuPaintingPageInput) {
  const { t } = useTranslation()
  const managed = isZhishuManaged()
  const busy = generating || submitting

  // The input box holds the draft's pictures; while it is folded away the painting's own ones are the draft.
  const materializeRef = useRef<MaterializeInputs>(null)
  const { inputFiles } = painting
  const drawAgain = useCallback(() => {
    void submit(materializeRef.current ?? (async () => ({ entries: inputFiles ?? [], complete: true })))
  }, [inputFiles, submit])

  // The picture a new draft is about to change, kept on the canvas so it does not vanish when 「接着改这张」 is clicked.
  const [editBase, setEditBase] = useState<{ paintingId: string; url: string }>()
  const openingEditRef = useRef(false)
  const focusPendingRef = useRef(false)
  const { providerId, model, params } = painting
  const editPicture = useCallback(
    async (file: FileMetadata, url: string) => {
      if (openingEditRef.current) return
      openingEditRef.current = true
      try {
        const entry = await dataApiService.get(`/files/entries/${file.id}`)
        if (!(await saveCurrent())) return
        const draft: PaintingData = {
          ...createDefaultPainting({ providerId, modelId: model }),
          params: params ?? {},
          inputFiles: [entry]
        }
        focusPendingRef.current = true
        setEditBase({ paintingId: draft.id, url })
        setCurrentPainting(draft)
      } catch (error) {
        logger.error('Failed to open a painting for another edit', error as Error)
        toast.error(t('zhishu.paintings.edit_failed'))
      } finally {
        openingEditRef.current = false
      }
    },
    [model, params, providerId, saveCurrent, setCurrentPainting, t]
  )
  useEffect(() => {
    if (focusPendingRef.current && focusPrompt?.()) focusPendingRef.current = false
  }, [focusPrompt])

  useEffect(() => {
    if (!managed || !active) return
    setZhishuPaintingOnScreen(painting.id)
    return () => setZhishuPaintingOnScreen(null)
  }, [active, managed, painting.id])
  useEffect(() => {
    if (!generating) forgetZhishuPaintingWait(painting.id)
  }, [generating, painting.id])

  const promptRef = useRef(painting.prompt)
  promptRef.current = painting.prompt
  const presetPrompts = useMemo(
    () => [...templates.map(({ prompt }) => prompt), ...ZHISHU_PAINTING_IDEAS.map((idea) => t(idea.promptKey))],
    [t, templates]
  )
  /** Resolves false when the user would rather keep what they wrote. */
  const pickPrompt = useCallback(
    async (prompt: string): Promise<boolean> => {
      if (managed && isOwnPaintingPrompt(promptRef.current, presetPrompts)) {
        const replace = await popup.confirm({
          title: t('zhishu.paintings.replace_prompt'),
          okText: t('zhishu.paintings.replace_prompt_ok'),
          centered: true
        })
        if (!replace) return false
      }
      setCurrentPainting((current) => ({ ...current, prompt }))
      return true
    },
    [managed, presetPrompts, setCurrentPainting, t]
  )

  const [photoRequest, setPhotoRequest] = useState(0)
  const pickIdea = useCallback(
    async (idea: ZhishuPaintingIdea) => {
      if ((await pickPrompt(t(idea.promptKey))) && idea.needsPhoto) setPhotoRequest((count) => count + 1)
    },
    [pickPrompt, t]
  )

  const hasPicture = painting.files.length > 0
  // The receipt is what the picture was drawn with; once the draft moved on, the send button is the honest one.
  const receipt = historyItems.find((item) => item.id === painting.id)
  const unchanged = !receipt || (receipt.prompt === painting.prompt && (receipt.model ?? model) === model)

  let imageCover: ReactNode
  if (managed && !hasPicture && !generating) {
    if (editBase?.paintingId === painting.id && !painting.persistedAt) {
      imageCover = (
        <figure className="flex max-h-full min-h-0 max-w-full flex-col items-center gap-2">
          <img src={editBase.url} alt="" draggable={false} className="min-h-0 max-w-full rounded-md object-contain" />
          <figcaption className="shrink-0 text-center text-muted-foreground text-xs">
            {t('zhishu.paintings.edit_hint')}
          </figcaption>
        </figure>
      )
    } else if (painting.persistedAt) {
      imageCover = (
        <ZhishuPaintingFailed key={painting.id} painting={painting} busy={submitting} onAgain={drawAgain} />
      )
    }
  }

  const renderFooter: ArtboardProps['renderFooter'] = managed
    ? (shown) => {
        if (!generating && !shown) return null
        return (
          <div className="flex min-h-9 min-w-0 shrink-0 flex-wrap items-center justify-center gap-1.5 pt-2">
            {shown ? (
              <ZhishuPaintingActions
                file={shown.file}
                imageUrl={shown.url}
                prompt={painting.prompt}
                busy={busy}
                onEdit={() => void editPicture(shown.file, shown.url)}
                onAgain={unchanged ? drawAgain : undefined}
                cost={
                  dockCollapsed && unchanged ? (
                    <span className="flex min-h-7 min-w-0 items-center">
                      <Suspense fallback={null}>
                        <ZhishuImageCreditHint
                          model={model}
                          images={finiteNumberOr(params?.numImages, 1)}
                          generating={generating}
                          again
                        />
                      </Suspense>
                    </span>
                  ) : undefined
                }
              />
            ) : (
              <ZhishuPaintingWait key={painting.id} paintingId={painting.id} />
            )}
          </div>
        )
      }
    : undefined

  const artboard: Partial<ArtboardProps> = { imageCover, renderFooter }
  // The name the model picker shows for it; the canvas would otherwise print the id.
  if (managed && outputModel?.model) {
    artboard.outputModel = { ...outputModel, model: zhishuImageModelName(outputModel.model, t) }
  }

  return { artboard, materializeRef, photoRequest, pickPrompt, pickIdea }
}
