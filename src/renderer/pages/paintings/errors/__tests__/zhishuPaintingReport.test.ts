import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@renderer/i18n/resolver'
import { ipcApi } from '@renderer/ipc'
import type { FileEntry } from '@shared/data/types/file'
import { aiErrorCodes } from '@shared/ipc/errors/ai'
import { IpcError } from '@shared/ipc/errors/IpcError'

import { runPainting } from '../../model/runPainting'
import type { PaintingData } from '../../model/types/paintingData'
import { reportZhishuPaintingFailure } from '../zhishuPaintingReport'

const painting: PaintingData = {
  id: 'painting-1',
  providerId: 'zhishu',
  mode: 'edit',
  model: 'gpt-image-2',
  prompt: '一只戴帽子的猫',
  files: [],
  inputFiles: [{ id: 'a', size: 3 * 1024 * 1024 } as FileEntry],
  params: { size: '3840x2160', quality: '', negativePrompt: '不要背景' }
}

/** What the page catches when main's image request fails with this error. */
const failedRun = (detail: object) =>
  runPainting(() =>
    Promise.reject(new IpcError(aiErrorCodes.AI_REQUEST_FAILED, '', { name: 'Error', stack: null, ...detail }))
  ).catch((error: unknown) => error)

describe('reporting a failed painting to the site', () => {
  let request: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    request = vi.spyOn(ipcApi, 'request').mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
  })

  const sent = () => {
    expect(request).toHaveBeenCalledOnce()
    const [route, report] = request.mock.calls[0] as [string, { message: string; detail: string }]
    expect(route).toBe('zhishu.report_painting_failure')
    return report
  }

  it("sends the site's own words with the status, the model and the settings, but nothing the user wrote", async () => {
    const error = await failedRun({ message: '无权访问 gpt-image-2 分组', statusCode: 403 })
    reportZhishuPaintingFailure(painting, error, Date.now() - 2000)

    const { message, detail } = sent()
    expect(message).toBe('无权访问 gpt-image-2 分组')
    expect(detail.split('\n')).toEqual([
      `${i18n.t('zhishu.paintings.report_shown')}: ${i18n.t('zhishu.paintings.failed_unknown')}`,
      `${i18n.t('paintings.model')}: gpt-image-2`,
      `${i18n.t('error.statusCode')}: 403`,
      `${i18n.t('zhishu.paintings.report_references')}: 1 (3.0 MB)`,
      `${i18n.t('error.parameter')}: size=3840x2160`,
      `${i18n.t('terminal.blocks.duration')}: 2s`
    ])
  })

  it('sends the reply behind a refused key, without the key', async () => {
    const error = await failedRun({
      message: 'Incorrect API key provided: sk-abcdefghijklmnopqrstuvwxyz0123456789',
      statusCode: 401
    })
    reportZhishuPaintingFailure(painting, error, Date.now())

    const { message, detail } = sent()
    expect(message).toContain('Incorrect API key provided')
    expect(message + detail).not.toContain('abcdefghijklmnopqrstuvwxyz0123456789')
  })

  it('sends a failure on this computer with where it happened, without the user name', async () => {
    const error = await failedRun({
      message: 'Input image exceeds pixel limit',
      stack: 'Error: Input image exceeds pixel limit\n    at C:\\Users\\zhangsan\\AppData\\app.js:1:2'
    })
    reportZhishuPaintingFailure(painting, error, Date.now())

    const { message, detail } = sent()
    expect(message).toBe('Input image exceeds pixel limit')
    expect(detail).toContain('app.js:1:2')
    expect(detail).not.toContain('zhangsan')
  })

  it('does not break the page when the report cannot be sent', () => {
    request.mockRejectedValue(new Error('offline'))
    expect(() => reportZhishuPaintingFailure(painting, 'odd failure', Date.now())).not.toThrow()
    expect(sent().message).toBe('odd failure')
  })

  it('sends nothing in the upstream build', () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
    reportZhishuPaintingFailure(painting, new Error('busy'), Date.now())
    expect(request).not.toHaveBeenCalled()
  })
})
