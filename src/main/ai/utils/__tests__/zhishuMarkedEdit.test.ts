import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { toMarkedEdit } from '../zhishuMarkedEdit'

const toDataUrl = (bytes: Buffer, type: string) => `data:${type};base64,${bytes.toString('base64')}`
const decode = (value: string) => Buffer.from(value.slice(value.indexOf(',') + 1), 'base64')
const blue = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: '#0000ff' } })

/** The editor's export: the left half painted white (change), the rest black. */
async function leftHalfMask(width: number, height: number) {
  const white = await sharp({ create: { width: width / 2, height, channels: 3, background: '#ffffff' } })
    .png()
    .toBuffer()
  const mask = await sharp({ create: { width, height, channels: 3, background: '#000000' } })
    .composite([{ input: white, left: 0, top: 0 }])
    .png()
    .toBuffer()
  return toDataUrl(mask, 'image/png')
}

async function colorAt(image: string, x: number, y: number) {
  const { data, info } = await sharp(decode(image)).raw().toBuffer({ resolveWithObject: true })
  const start = (y * info.width + x) * info.channels
  return { red: data[start], blue: data[start + 2] }
}

describe('toMarkedEdit', () => {
  it('adds a copy with the painted area in red last and explains it after the prompt', async () => {
    const image = toDataUrl(await blue(80, 40).png().toBuffer(), 'image/png')
    const reference = toDataUrl(await blue(8, 8).png().toBuffer(), 'image/png')

    const result = await toMarkedEdit('加一个苹果', [image, reference], await leftHalfMask(80, 40))

    expect(result.prompt).toMatch(/^加一个苹果\n\n.*last image/)
    expect(result.images).toHaveLength(3)
    expect(result.images.slice(0, 2)).toEqual([image, reference])
    const painted = await colorAt(result.images[2], 10, 20)
    expect(painted.red).toBeGreaterThan(120)
    const rest = await colorAt(result.images[2], 70, 20)
    expect(rest.red).toBeLessThan(20)
    expect(rest.blue).toBeGreaterThan(230)
  })

  it('turns a rotated photo upright so both copies match what was painted on', async () => {
    // Stored 40x60 and shown 60x40: the mask was painted over the 60x40 view.
    const photo = await blue(40, 60).withMetadata({ orientation: 6 }).jpeg().toBuffer()

    const result = await toMarkedEdit('x', [toDataUrl(photo, 'image/jpeg')], await leftHalfMask(60, 40))

    for (const image of result.images) {
      expect(await sharp(decode(image)).metadata()).toMatchObject({ width: 60, height: 40 })
    }
  })

  it('keeps a large original and shrinks only the marked copy', async () => {
    const image = toDataUrl(await blue(4000, 2000).jpeg().toBuffer(), 'image/jpeg')

    const result = await toMarkedEdit('x', [image], await leftHalfMask(4000, 2000))

    expect(result.images[0]).toBe(image)
    expect(await sharp(decode(result.images[1])).metadata()).toMatchObject({ width: 2048, height: 1024 })
  })
})
