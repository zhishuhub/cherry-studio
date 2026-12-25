import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { dataApiService } from '@data/DataApiService'
import { popup } from '@renderer/services/popup'
import type { FileMetadata } from '@renderer/types/file'

import type { PaintingData } from '../../model/types/paintingData'
import type { MaterializeInputs } from '../usePaintingGenerationSubmit'
import { useZhishuPaintingPage } from '../useZhishuPaintingPage'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key })
}))

vi.mock('@renderer/hooks/useZhishuBalance', () => ({
  useZhishuBalance: () => ({ loggedIn: true, balance: { data: undefined }, refresh: vi.fn() })
}))

const file = { id: 'picture', name: 'picture.png', ext: '.png', path: '/tmp/picture.png' } as FileMetadata

const drawn: PaintingData = {
  id: 'painting-1',
  providerId: 'zhishu',
  mode: 'generate',
  model: 'gpt-image-2',
  prompt: 'a cat',
  files: [file],
  params: { size: '1024x1536' },
  persistedAt: '2026-12-24T00:00:00Z'
}

function setup(painting: PaintingData, overrides: Partial<Parameters<typeof useZhishuPaintingPage>[0]> = {}) {
  const props = {
    painting,
    outputModel: undefined,
    historyItems: [painting],
    templates: [{ prompt: 'a template' }],
    active: true,
    generating: false,
    submitting: false,
    dockCollapsed: true,
    focusPrompt: undefined,
    submit: vi.fn<(materialize: MaterializeInputs) => Promise<void>>(async () => {}),
    saveCurrent: vi.fn(async () => true),
    setCurrentPainting: vi.fn(),
    ...overrides
  }
  return { ...renderHook(() => useZhishuPaintingPage(props)), props }
}

describe('useZhishuPaintingPage', () => {
  beforeEach(() => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
  })

  it('draws the same picture again with the references it was drawn with', async () => {
    const reference = { id: 'reference' } as NonNullable<PaintingData['inputFiles']>[number]
    const { result, props } = setup({ ...drawn, inputFiles: [reference] })
    render(<>{result.current.artboard.renderFooter?.({ file, url: 'file:///tmp/picture.png' })}</>)

    await userEvent.click(screen.getByRole('button', { name: 'zhishu.paintings.again' }))

    expect(props.submit).toHaveBeenCalledOnce()
    const materialize = vi.mocked(props.submit).mock.calls[0][0]
    await expect(materialize()).resolves.toEqual({ entries: [reference], complete: true })
  })

  it('locks the buttons that lead to another paid run while one is under way', () => {
    const { result } = setup(drawn, { submitting: true })
    render(<>{result.current.artboard.renderFooter?.({ file, url: 'file:///tmp/picture.png' })}</>)

    expect(screen.getByRole('button', { name: 'zhishu.paintings.again' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'zhishu.paintings.save' })).toBeEnabled()
  })

  it('does not offer to repeat a picture whose description was changed since', () => {
    const { result } = setup({ ...drawn, prompt: 'a dog' }, { historyItems: [drawn] })
    render(<>{result.current.artboard.renderFooter?.({ file, url: 'file:///tmp/picture.png' })}</>)

    expect(screen.queryByRole('button', { name: 'zhishu.paintings.again' })).not.toBeInTheDocument()
  })

  it('opens a new draft with the picture attached and the same options to edit it', async () => {
    const entry = { id: 'picture', ext: 'png' }
    vi.spyOn(dataApiService, 'get').mockResolvedValue(entry as never)
    const { result, props } = setup(drawn)
    render(<>{result.current.artboard.renderFooter?.({ file, url: 'file:///tmp/picture.png' })}</>)

    await userEvent.click(screen.getByRole('button', { name: 'zhishu.paintings.edit' }))

    await waitFor(() => expect(props.setCurrentPainting).toHaveBeenCalledOnce())
    const draft = vi.mocked(props.setCurrentPainting).mock.calls[0][0]
    expect(draft).toMatchObject({
      providerId: 'zhishu',
      model: 'gpt-image-2',
      prompt: '',
      files: [],
      inputFiles: [entry],
      params: { size: '1024x1536' }
    })
    expect(draft).not.toHaveProperty('persistedAt')
  })

  it('shows why a run failed where the picture would be, and only that there is none otherwise', () => {
    const failed = setup({ ...drawn, files: [], generationStatus: 'failed', generationError: 'Too many requests' })
    const view = render(<>{failed.result.current.artboard.imageCover}</>)
    expect(screen.getByText('zhishu.paintings.failed_busy')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'zhishu.paintings.again_once' })).toBeEnabled()
    view.unmount()

    const lost = setup({ ...drawn, files: [] })
    render(<>{lost.result.current.artboard.imageCover}</>)
    expect(screen.getByText('zhishu.paintings.no_image')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('shows no failure while a run is under way or for a draft never drawn', () => {
    expect(setup({ ...drawn, files: [] }, { generating: true }).result.current.artboard.imageCover).toBeUndefined()
    expect(setup({ ...drawn, files: [], persistedAt: undefined }).result.current.artboard.imageCover).toBeUndefined()
  })

  it('keeps what the user wrote unless they agree to replace it', async () => {
    const confirm = vi.spyOn(popup, 'confirm').mockResolvedValue(false)
    const { result, props } = setup({ ...drawn, prompt: 'my own words' })

    await act(async () => expect(await result.current.pickPrompt('a template')).toBe(false))
    expect(confirm).toHaveBeenCalledOnce()
    expect(props.setCurrentPainting).not.toHaveBeenCalled()

    confirm.mockResolvedValue(true)
    await act(async () => expect(await result.current.pickPrompt('a template')).toBe(true))
    expect(props.setCurrentPainting).toHaveBeenCalledOnce()
  })
})
