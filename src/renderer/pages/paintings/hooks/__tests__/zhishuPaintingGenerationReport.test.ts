import { MockUseDataApiUtils } from '@test-mocks/renderer/useDataApi'
import { act, renderHook } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { reportZhishuPaintingFailure } from '../../errors/zhishuPaintingReport'
import { generatePainting } from '../../model/generatePainting'
import { abortPaintingGeneration } from '../../model/paintingAbortControllerStore'
import type { PaintingData } from '../../model/types/paintingData'
import { usePaintingGeneration } from '../usePaintingGeneration'

vi.mock('../../errors/zhishuPaintingFailure', () => ({ presentZhishuPaintingFailure: () => true }))
vi.mock('../../errors/zhishuPaintingReport', () => ({ reportZhishuPaintingFailure: vi.fn() }))
vi.mock('../../model/generatePainting', () => ({ generatePainting: vi.fn() }))
vi.mock('../usePaintingProviderRuntime', () => ({
  usePaintingProviderRuntime: (id: string) => ({ provider: { id, isEnabled: true, getApiKey: async () => 'key' } })
}))

const initial: PaintingData = {
  id: 'painting-1',
  providerId: 'zhishu',
  model: 'gpt-image-2',
  mode: 'generate',
  prompt: 'A garden',
  files: [],
  persistedAt: '2026-12-30T00:00:00Z',
  params: {}
}

async function runFailingWith(error: unknown, beforeFailing = () => {}) {
  vi.mocked(generatePainting).mockImplementationOnce(async () => {
    beforeFailing()
    throw error
  })
  const patch = vi.fn().mockResolvedValue({ id: initial.id, createdAt: initial.persistedAt })
  MockUseDataApiUtils.mockMutationWithTrigger('PATCH', '/paintings/:id', patch)
  const { result } = renderHook(() => {
    const [painting, setPainting] = useState(initial)
    return { painting, ...usePaintingGeneration({ painting, onPaintingChange: setPainting }) }
  })
  await act(async () => {
    await result.current.generate([], () => {})
  })
  return result
}

describe('a painting run that fails', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    MockUseDataApiUtils.resetMocks()
  })

  it('is reported with the painting and the original error', async () => {
    const error = new Error('Input image exceeds pixel limit')
    const result = await runFailingWith(error)

    expect(result.current.painting.generationStatus).toBe('failed')
    expect(reportZhishuPaintingFailure).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: initial.id, model: initial.model }),
      error,
      expect.any(Number)
    )
  })

  it('is not reported when the user stopped it', async () => {
    const result = await runFailingWith(new DOMException('Image generation aborted', 'AbortError'), () =>
      abortPaintingGeneration(initial.id)
    )

    expect(result.current.painting.generationStatus).toBe('canceled')
    expect(reportZhishuPaintingFailure).not.toHaveBeenCalled()
  })
})
