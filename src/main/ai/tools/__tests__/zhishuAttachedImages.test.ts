import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as z from 'zod'

const { findById } = vi.hoisted(() => ({ findById: vi.fn() }))

vi.mock('@application', () => ({ application: { get: () => ({ findById }) } }))

import { IpcError } from '@shared/ipc/errors/IpcError'
import { zhishuErrorCodes } from '@shared/ipc/errors/zhishu'
import { ZHISHU_MODEL_BUSY_MESSAGE } from '@shared/utils/zhishuSiteError'

import { buildGenerateImageToolSchema } from '../generateImageTool'
import {
  resolveZhishuAttachedImages,
  ZHISHU_IMAGE_IDS_DESCRIPTION,
  zhishuPaintingFailureNote
} from '../zhishuAttachedImages'

const attachments = ['photo-old', 'report', 'photo-new'].map((fileEntryId) => ({
  fileEntryId,
  handle: fileEntryId,
  displayName: fileEntryId
}))

describe('the image tool on pictures the user attached', () => {
  beforeEach(() => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    findById.mockReset()
    findById.mockImplementation(async (id: string) => ({ id, ext: id === 'report' ? 'pdf' : 'png' }))
  })

  it('counts attached-N back from the newest picture and skips other files', async () => {
    await expect(resolveZhishuAttachedImages(['attached-1', 'attached-2'], attachments)).resolves.toEqual([
      'photo-new',
      'photo-old'
    ])
  })

  it('leaves generated ids alone and does not guess for a picture that is not there', async () => {
    await expect(resolveZhishuAttachedImages(['generated-id', 'attached-3'], attachments)).resolves.toEqual([
      'generated-id',
      'attached-3'
    ])
  })

  it('skips a picture whose file is gone, which the model no longer sees either', async () => {
    findById.mockImplementation(async (id: string) => (id === 'photo-new' ? null : { id, ext: 'png' }))
    await expect(resolveZhishuAttachedImages(['attached-1'], [attachments[0], attachments[2]])).resolves.toEqual([
      'photo-old'
    ])
  })

  it('does not count a BMP image, in whose place the model only reads a note', async () => {
    findById.mockImplementation(async (id: string) => ({ id, ext: id === 'photo-new' ? 'BMP' : 'png' }))
    await expect(resolveZhishuAttachedImages(['attached-1'], [attachments[0], attachments[2]])).resolves.toEqual([
      'photo-old'
    ])
  })

  it('does nothing in the upstream build', async () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
    await expect(resolveZhishuAttachedImages(['attached-1'], attachments)).resolves.toEqual(['attached-1'])
    expect(findById).not.toHaveBeenCalled()
  })

  it('tells the model how to name attached pictures in the tool contract', () => {
    const schema = buildGenerateImageToolSchema(
      { modes: { generate: { supports: {} }, edit: { supports: {} } } },
      { imageIdsDescription: ZHISHU_IMAGE_IDS_DESCRIPTION }
    )
    const json = z.toJSONSchema(schema) as { properties: Record<string, { description?: string }> }
    expect(json.properties.image_ids.description).toContain('attached-1')
  })
})

describe('zhishuPaintingFailureNote', () => {
  beforeEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', true))

  it.each([
    [Object.assign(new Error('用户额度不足, 剩余额度: ＄0.00'), { statusCode: 403 }), 'top up'],
    [Object.assign(new Error('Request blocked: content_policy_violation'), { statusCode: 400 }), 'another way']
  ])('stops retries another try cannot fix (%#)', (error, advice) => {
    const note = zhishuPaintingFailureNote(error)
    expect(note).toContain(advice)
    expect(note).toContain('do not retry')
  })

  it.each([
    ['a dropped connection', new Error('Cannot connect to API: net::ERR_INTERNET_DISCONNECTED')],
    ['a connection cut off while waiting', new Error('Cannot connect to API: net::ERR_CONNECTION_RESET')],
    ['a timeout', new Error('The operation timed out')],
    ['a gateway timeout', Object.assign(new Error('Gateway Timeout'), { statusCode: 504 })],
    ['a failure nobody has seen', new Error('something odd')]
  ])('leaves drawing again after %s to the user, who may already have paid', (_case, error) => {
    const note = zhishuPaintingFailureNote(error)
    expect(note).toContain('may already have been charged')
    expect(note).toContain('ask whether to draw it once more')
  })

  it.each([
    ['a busy site', Object.assign(new Error('refused'), { statusCode: 503 })],
    ['too many requests', Object.assign(new Error('refused'), { statusCode: 429 })],
    ['a refused image key, which is asked for anew', Object.assign(new Error('refused'), { statusCode: 401 })],
    ['a 401 told as a busy model', Object.assign(new Error(ZHISHU_MODEL_BUSY_MESSAGE), { statusCode: 401 })],
    ['a site out of reach before any drawing', new IpcError(zhishuErrorCodes.NETWORK, 'Could not reach the site')]
  ])('leaves %s to the usual retry', (_case, error) => {
    expect(zhishuPaintingFailureNote(error)).toBeUndefined()
  })
})
