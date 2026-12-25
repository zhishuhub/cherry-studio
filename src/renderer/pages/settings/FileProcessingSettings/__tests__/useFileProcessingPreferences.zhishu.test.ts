import { renderHook } from '@testing-library/react'
import { MockUsePreferenceUtils } from '@test-mocks/renderer/usePreference'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useFileProcessingPreferences } from '../hooks/useFileProcessingPreferences'

const listed = () => renderHook(() => useFileProcessingPreferences()).result.current.processors.map(({ id }) => id)

describe('useFileProcessingPreferences in the Zhishu build', () => {
  beforeEach(() => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    MockUsePreferenceUtils.resetMocks()
  })
  afterEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', false))

  it('lists online services only once set up or in use', () => {
    MockUsePreferenceUtils.setMultiplePreferenceValues({ 'feature.file_processing.overrides': {} })
    expect(listed()).toEqual(expect.arrayContaining(['system', 'tesseract', 'local-paddleocr', 'local-document']))
    expect(listed()).not.toEqual(expect.arrayContaining(['mineru']))
    expect(listed()).not.toEqual(expect.arrayContaining(['mistral']))

    MockUsePreferenceUtils.setMultiplePreferenceValues({
      'feature.file_processing.overrides': { mistral: { apiKeys: ['key'] } },
      'feature.file_processing.default_document_to_markdown': 'mineru'
    })
    expect(listed()).toEqual(expect.arrayContaining(['mineru', 'mistral']))
    expect(listed()).not.toEqual(expect.arrayContaining(['doc2x']))
  })
})
