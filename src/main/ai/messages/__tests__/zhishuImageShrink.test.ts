import { randomBytes } from 'node:crypto'

import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'

import type { FileUIPart } from '@shared/data/types/message'

vi.mock('@shared/data/presets/zhishu', () => ({ isZhishuManaged: () => true }))

vi.mock('@logger', () => ({
  loggerService: { withContext: () => ({ debug: vi.fn(), warn: vi.fn(), info: vi.fn(), error: vi.fn() }) }
}))

vi.mock('@application', async () => {
  const { mockApplicationFactory } = await import('@test-mocks/main/application')
  return mockApplicationFactory()
})

import { materializeNativeFilePart } from '../fileProcessor'
import {
  ZHISHU_IMAGE_MAX_BYTES,
  ZHISHU_IMAGE_MAX_EDGE,
  ZHISHU_IMAGE_TARGET_BYTES,
  zhishuImageTargetEdge
} from '../zhishuImageShrink'

const MB = 1024 * 1024

function imagePart(bytes: Buffer, mediaType: string): FileUIPart {
  return { type: 'file', mediaType, filename: 'shot', url: `data:${mediaType};base64,${bytes.toString('base64')}` }
}

function dataUrlBytes(url: string): Buffer {
  return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')
}

describe('zhishuImageTargetEdge', () => {
  it('leaves an image that fits both limits alone', () => {
    expect(zhishuImageTargetEdge(4096, 3000, 1 * MB)).toBeNull()
  })

  it('brings the long edge down to the cap', () => {
    expect(zhishuImageTargetEdge(8192, 4096, 1 * MB)).toBe(ZHISHU_IMAGE_MAX_EDGE)
    expect(zhishuImageTargetEdge(100, 9000, 1 * MB)).toBe(ZHISHU_IMAGE_MAX_EDGE)
  })

  it('shrinks an image too heavy for its size by the square root of the excess', () => {
    expect(zhishuImageTargetEdge(3000, 2000, 8 * MB)).toBe(
      Math.floor(3000 * Math.sqrt(ZHISHU_IMAGE_TARGET_BYTES / (8 * MB)))
    )
  })

  it('takes the stricter of the two limits', () => {
    expect(zhishuImageTargetEdge(10000, 5000, 16 * MB)).toBe(ZHISHU_IMAGE_MAX_EDGE)
    expect(zhishuImageTargetEdge(5000, 5000, 64 * MB)).toBe(
      Math.floor(5000 * Math.sqrt(ZHISHU_IMAGE_TARGET_BYTES / (64 * MB)))
    )
  })
})

describe('materializeNativeFilePart in the Zhishu build', () => {
  it('scales a very long screenshot down for the model and keeps its format', async () => {
    const bytes = await sharp({ create: { width: 9000, height: 120, channels: 3, background: '#336699' } })
      .png()
      .toBuffer()

    const out = await materializeNativeFilePart(imagePart(bytes, 'image/png'))

    expect(out?.mediaType).toBe('image/png')
    expect(out?.url.startsWith('data:image/png;base64,')).toBe(true)
    const metadata = await sharp(dataUrlBytes(out!.url)).metadata()
    expect(metadata.format).toBe('png')
    expect(metadata.width).toBe(ZHISHU_IMAGE_MAX_EDGE)
    expect(Math.abs(metadata.height - (120 * ZHISHU_IMAGE_MAX_EDGE) / 9000)).toBeLessThanOrEqual(1)
  })

  it('brings a heavy image under the size cap with a media type that matches its bytes, the same on every call', async () => {
    const edge = 1600
    const bytes = await sharp(randomBytes(edge * edge * 3), { raw: { width: edge, height: edge, channels: 3 } })
      .png({ compressionLevel: 0 })
      .toBuffer()
    expect(bytes.length).toBeGreaterThan(ZHISHU_IMAGE_MAX_BYTES)
    const part = imagePart(bytes, 'image/png')

    const first = await materializeNativeFilePart(part)
    const again = await materializeNativeFilePart(part)

    const output = dataUrlBytes(first!.url)
    expect(output.length).toBeLessThanOrEqual(ZHISHU_IMAGE_MAX_BYTES)
    const metadata = await sharp(output).metadata()
    expect(first?.mediaType).toBe(`image/${metadata.format}`)
    expect(first?.url.startsWith(`data:image/${metadata.format};base64,`)).toBe(true)
    expect(again).toEqual(first)
  })

  it('still pads a long, thin screenshot that the shrink leaves thinner than the minimum edge', async () => {
    const bytes = await sharp({ create: { width: 20000, height: 10, channels: 3, background: '#336699' } })
      .png()
      .toBuffer()

    const out = await materializeNativeFilePart(imagePart(bytes, 'image/png'))

    const metadata = await sharp(dataUrlBytes(out!.url)).metadata()
    expect(out?.mediaType).toBe(`image/${metadata.format}`)
    expect(metadata.width).toBe(ZHISHU_IMAGE_MAX_EDGE)
    expect(metadata.height).toBe(15)
  })

  it('sends an image that already fits exactly as it was', async () => {
    const bytes = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#808080' } })
      .jpeg()
      .toBuffer()
    const part = imagePart(bytes, 'image/jpeg')

    const out = await materializeNativeFilePart(part)

    expect(out).toEqual(part)
  })
})
