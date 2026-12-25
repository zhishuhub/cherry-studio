import type { UIMessage } from 'ai'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CherryMessagePart, CherryUIMessage } from '@shared/data/types/message'

vi.mock('@logger', () => ({
  loggerService: { withContext: () => ({ debug: vi.fn(), warn: vi.fn(), info: vi.fn(), error: vi.fn() }) }
}))

const mocks = vi.hoisted(() => ({ ext: 'png', ocr: vi.fn<() => Promise<string>>(), materialize: vi.fn() }))
vi.mock('@application', () => ({
  application: {
    get: (name: string) =>
      name === 'FileProcessingService' ? { ocrImage: mocks.ocr } : { getById: async () => ({ ext: mocks.ext }) }
  }
}))
vi.mock('../fileProcessor', () => ({ materializeNativeFilePart: mocks.materialize }))
vi.mock('../attachmentTextExtraction', () => ({ extractDocumentText: vi.fn(), noExtractableTextNote: vi.fn() }))

import { collectFileAttachments, prepareChatMessages } from '../attachmentRouting'

const image = (filename: string, mediaType: string): CherryMessagePart => ({
  type: 'file',
  url: `file:///x/${filename}`,
  mediaType,
  filename,
  providerMetadata: { cherry: { fileEntryId: filename } }
})
const message = (id: string, ...parts: CherryMessagePart[]): CherryUIMessage => ({ id, role: 'user', parts })
const question: CherryMessagePart = { type: 'text', text: 'And now?' }

const prepare = (sent: CherryUIMessage[], imageInput: boolean, keepUnroutableFileParts?: boolean) => {
  const messages = sent as UIMessage[]
  return prepareChatMessages(messages, {
    attachments: collectFileAttachments(messages),
    nativeSupport: { image: imageInput, pdf: false, audio: false, video: false },
    isToolCapable: false,
    keepUnroutableFileParts
  })
}

beforeEach(() => {
  vi.stubGlobal('__ZHISHU_MANAGED__', true)
  mocks.ext = 'png'
  mocks.ocr.mockReset()
  mocks.materialize.mockReset().mockImplementation(async (part: object) => ({ ...part, url: 'data:image/x;base64,AA==' }))
})
afterEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', false))

describe('BMP images in the Zhishu build', () => {
  const bmp = image('scan.bmp', 'image/bmp')

  it('reach the model as a note that says to save them as PNG', async () => {
    mocks.ext = 'bmp'
    const [prepared] = await prepare([message('m1', bmp, question)], true)
    expect(prepared.parts).toEqual([{ type: 'text', text: expect.stringMatching(/"scan\.bmp".*PNG/) }, question])
  })

  it('stay files for an agent, which gets the path and can convert them', async () => {
    mocks.ext = 'bmp'
    const [prepared] = await prepare([message('m1', bmp)], true, true)
    expect(prepared.parts).toEqual([expect.objectContaining({ type: 'file', mediaType: 'image/bmp' })])
  })

  it('leaves other images and the upstream build alone', async () => {
    const [prepared] = await prepare([message('m1', image('photo.png', 'image/png'))], true)
    expect(prepared.parts).toEqual([expect.objectContaining({ type: 'file' })])

    vi.stubGlobal('__ZHISHU_MANAGED__', false)
    mocks.ext = 'bmp'
    const [upstream] = await prepare([message('m1', bmp)], true)
    expect(upstream.parts).toEqual([expect.objectContaining({ type: 'file' })])
  })
})

describe('an image whose text could not be read, sent to a model without vision', () => {
  const photo = image('photo.png', 'image/png')

  it('fails the message it came with', async () => {
    mocks.ocr.mockRejectedValue(new Error('no OCR'))
    await expect(prepare([message('m1', photo)], false)).rejects.toThrow()
  })

  it('becomes a note in later messages, so the conversation goes on', async () => {
    mocks.ocr.mockRejectedValue(new Error('no OCR'))
    const [first, second] = await prepare([message('m1', photo), message('m2', question)], false)
    expect(first.parts).toEqual([{ type: 'text', text: expect.stringContaining('photo.png') }])
    expect(second.parts).toEqual([question])
  })
})
