import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@logger', () => ({
  loggerService: { withContext: () => ({ debug: vi.fn(), warn: vi.fn(), info: vi.fn(), error: vi.fn() }) }
}))

import { normalizeImageEditInputs } from '../normalizeImageEditInputs'
import { shrinkHugeReferences } from '../zhishuHugeReferences'
import { toMarkedEdit } from '../zhishuMarkedEdit'

const toDataUrl = (bytes: Buffer, type: string) => `data:${type};base64,${bytes.toString('base64')}`
const decode = (value: string) => Buffer.from(value.slice(value.indexOf(',') + 1), 'base64')
const plain = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#3366aa' }, limitInputPixels: false })

describe('shrinkHugeReferences', () => {
  it.each(['jpeg', 'png'] as const)('scales a %s over 100 megapixels down so the run goes ahead', async (format) => {
    const huge = toDataUrl(await plain(12_000, 9000).toFormat(format).toBuffer(), `image/${format}`)

    const sent = await shrinkHugeReferences([huge])

    await expect(normalizeImageEditInputs(sent)).resolves.toHaveLength(1)
    expect(await sharp(decode(sent[0])).metadata()).toMatchObject({ width: 4096, height: 3072 })
  })

  it('sends every other picture byte for byte, in order', async () => {
    const photo = toDataUrl(await plain(6000, 4000).jpeg().toBuffer(), 'image/jpeg')
    const broken = toDataUrl(Buffer.from('not a picture'), 'image/png')
    const images = [photo, 'https://site.test/a.png', broken]

    await expect(shrinkHugeReferences(images)).resolves.toEqual(images)
  })

  it('still takes a painted edit of a huge picture, whose mask has the same number of pixels', async () => {
    const huge = toDataUrl(await plain(12_000, 9000).jpeg().toBuffer(), 'image/jpeg')
    const mask = toDataUrl(await plain(12_000, 9000).png({ compressionLevel: 1 }).toBuffer(), 'image/png')

    const marked = await toMarkedEdit('x', await shrinkHugeReferences([huge]), mask)

    expect(marked.images).toHaveLength(2)
  })

  it('stops when the run is cancelled', async () => {
    const signal = AbortSignal.abort()
    await expect(shrinkHugeReferences(['https://site.test/a.png'], signal)).rejects.toBe(signal.reason)
  })
})
