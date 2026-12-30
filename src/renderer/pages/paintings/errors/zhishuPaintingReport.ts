import { cleanErrorWords } from '@renderer/components/ErrorDetailModal/zhishuErrorReport'
import i18n from '@renderer/i18n/resolver'
import { ipcApi } from '@renderer/ipc'
import { isZhishuTeamMember } from '@renderer/services/zhishuAppPage'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import type { SerializedError } from '@shared/types/error'

import type { PaintingData } from '../model/types/paintingData'
import { describeZhishuPaintingFailure } from './zhishuPaintingFailure'

const MAX_MESSAGE = 2000

/** `runPainting` keeps the reply it put into other words as the error's `cause`. */
function originalError(error: unknown): Partial<SerializedError> {
  if (!(error instanceof Error)) return { message: String(error) }
  if (error.cause && typeof error.cause === 'object') return error.cause as Partial<SerializedError>
  return { name: error.name, message: error.message, stack: error.stack }
}

/** The settings of the run, without the one the user writes in their own words. */
function describeParams(painting: PaintingData): string {
  const params = Object.entries(painting.params ?? {}).filter(
    ([key, value]) => key !== 'negativePrompt' && value !== undefined && value !== null && value !== ''
  )
  if (painting.maskDataUrl) params.push(['mask', true])
  return params.map(([key, value]) => `${key}=${String(value)}`).join(', ')
}

function describeReferences(painting: PaintingData): string {
  const files = painting.inputFiles ?? []
  if (files.length === 0) return ''
  const bytes = files.reduce((total, file) => total + ('size' in file ? file.size : 0), 0)
  return `${files.length} (${(bytes / 1024 / 1024).toFixed(1)} MB)`
}

/**
 * Zhishu build: tells the site why a painting failed. The site's usage records only hold requests it passed on to a
 * model, so one it refused earlier, or one that never left this computer, would leave no trace for the admin. What the
 * user wrote and the pictures are left out, and keys and the computer's user name are removed.
 */
export function reportZhishuPaintingFailure(painting: PaintingData, error: unknown, startedAt: number): void {
  if (!isZhishuManaged()) return
  const original = originalError(error)
  const shown = describeZhishuPaintingFailure(
    error instanceof Error ? error.message : String(error),
    isZhishuTeamMember()
  )
  const details: [string, string | number | null | undefined][] = [
    [i18n.t('zhishu.paintings.report_shown'), i18n.t(shown.reasonKey)],
    [i18n.t('paintings.model'), painting.model],
    [i18n.t('error.statusCode'), typeof original.statusCode === 'number' ? original.statusCode : undefined],
    [i18n.t('zhishu.paintings.report_references'), describeReferences(painting)],
    [i18n.t('error.parameter'), describeParams(painting)],
    [i18n.t('terminal.blocks.duration'), `${Math.round((Date.now() - startedAt) / 1000)}s`]
  ]
  const lines = details.filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`)
  if (original.stack) lines.push('', cleanErrorWords(original.stack))
  void ipcApi
    .request('zhishu.report_painting_failure', {
      message: (cleanErrorWords(original.message ?? '') || original.name || 'Unknown error').slice(0, MAX_MESSAGE),
      detail: lines.join('\n')
    })
    .catch(() => {})
}
