import { act, renderHook } from '@testing-library/react'
import { MockUsePreferenceUtils } from '@test-mocks/renderer/usePreference'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useZhishuDataFold } from '../zhishuDataFold'

const MENU = [
  { key: 'data' },
  { key: 'divider_1', isDivider: true },
  { key: 'local_backup' },
  { key: 's3' },
  { key: 'divider_2', isDivider: true },
  { key: 'import_settings' },
  { key: 'divider_3', isDivider: true },
  { key: 'export_menu' },
  { key: 'divider_note_export', isDivider: true },
  { key: 'notion' }
]
const EVERYTHING = MENU.map(({ key }) => key)

describe('useZhishuDataFold', () => {
  beforeEach(() => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    MockUsePreferenceUtils.resetMocks()
  })
  afterEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', false))

  const open = (panel: string) => {
    const { result, rerender } = renderHook((current: string) => useZhishuDataFold(current), { initialProps: panel })
    return { result, rerender, keys: () => result.current.visible(MENU).map(({ key }) => key) }
  }

  it('folds the rare panels with their group titles until the user asks for them', () => {
    const { result, keys } = open('data')
    expect(keys()).toEqual(['data', 'divider_1', 'local_backup', 'divider_2', 'import_settings'])
    expect(result.current.folded).toBe(true)

    act(() => result.current.unfold())
    expect(keys()).toEqual(EVERYTHING)
    expect(result.current.folded).toBe(false)
  })

  it('unfolds for a panel opened from the search and stays so', () => {
    const { rerender, keys } = open('notion')
    expect(keys()).toEqual(EVERYTHING)
    rerender('data')
    expect(keys()).toEqual(EVERYTHING)
  })

  it('never folds away something the user has set up', () => {
    MockUsePreferenceUtils.setPreferenceValue('data.backup.s3.endpoint', 'https://s3.test')
    const { result, keys } = open('data')
    expect(keys()).toEqual(EVERYTHING)
    expect(result.current.folded).toBe(false)
  })

  it('leaves the upstream build as it is', () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
    const { result, keys } = open('data')
    expect(keys()).toEqual(EVERYTHING)
    expect(result.current.folded).toBe(false)
  })
})
