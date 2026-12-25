import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { LocalModelBundleId, LocalModelCapability } from '@shared/data/presets/localModel'

import { usefulLocalModels } from '../zhishuLocalModels'

const mocks = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@renderer/ipc', () => ({ ipcApi: { request: mocks.request } }))

const EMBEDDING: { id: LocalModelBundleId; capability: LocalModelCapability } = {
  id: 'qwen3-embedding-0.6b',
  capability: 'embedding'
}
const OCR: { id: LocalModelBundleId; capability: LocalModelCapability } = { id: 'pp-ocrv6-medium', capability: 'ocr' }

describe('usefulLocalModels', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
  })
  afterEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', false))

  it('leaves out the embedding model unless its files take up space', async () => {
    mocks.request.mockResolvedValue({ status: 'not_downloaded' })
    await expect(usefulLocalModels([EMBEDDING, OCR])).resolves.toEqual([OCR])
    mocks.request.mockResolvedValue({ status: 'ready' })
    await expect(usefulLocalModels([EMBEDDING, OCR])).resolves.toEqual([EMBEDDING, OCR])
  })

  it('still lists the others when its state cannot be read', async () => {
    mocks.request.mockRejectedValue(new Error('EACCES'))
    await expect(usefulLocalModels([EMBEDDING, OCR])).resolves.toEqual([EMBEDDING, OCR])
  })

  it('lists every model in the upstream build', async () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
    await expect(usefulLocalModels([EMBEDDING, OCR])).resolves.toEqual([EMBEDDING, OCR])
    expect(mocks.request).not.toHaveBeenCalled()
  })
})
