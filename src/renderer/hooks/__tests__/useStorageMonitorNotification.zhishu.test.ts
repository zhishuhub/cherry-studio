import { renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import type { ToastConfig } from '@cherrystudio/ui'
import { cacheService } from '@data/CacheService'
import { toast } from '@renderer/services/toast'

vi.mock('@data/hooks/useCache', async (importOriginal) => importOriginal())
vi.mock('@logger', () => ({ loggerService: { withContext: () => ({ info: vi.fn() }) } }))
vi.mock('i18next', () => ({ t: (key: string) => key }))
vi.mock('@shared/data/presets/zhishu', () => ({ isZhishuManaged: () => true }))
const openRoute = vi.hoisted(() => vi.fn())
vi.mock('@renderer/services/mainWindowNavigation', () => ({ openRoute }))

const { useStorageMonitorNotification } = await import('../useStorageMonitorNotification')

it('leads straight to clearing the cache, not to the page that can erase everything', () => {
  cacheService.setShared('storage.health', { level: 'low', freeBytes: 1, totalBytes: 2, checkedAt: 3 })
  renderHook(() => useStorageMonitorNotification())

  const notice = vi.mocked(toast.warning).mock.calls[0][0] as ToastConfig
  void notice.action?.onClick()
  expect(openRoute).toHaveBeenCalledExactlyOnceWith('/settings/data', {
    panel: 'data',
    focusId: 'setting-data-data-clear-cache'
  })
})
