import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { toast } from '@renderer/services/toast'

import { openExternalWebsite } from '../website'

const mocks = vi.hoisted(() => ({ request: vi.fn() }))

vi.mock('@renderer/ipc', () => ({ ipcApi: { request: mocks.request } }))
vi.mock('@renderer/i18n/resolver', () => ({ default: { t: (key: string) => key } }))

const LINK = 'https://site.test/wallet'

describe('openExternalWebsite', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.request.mockReset().mockResolvedValue(undefined)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('opens the link without a toast', async () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    await openExternalWebsite(LINK)
    expect(mocks.request).toHaveBeenCalledExactlyOnceWith('system.shell.open_external_website', LINK)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('offers the link to copy in the Zhishu build when the computer has no browser to open it', async () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    mocks.request.mockRejectedValue(new Error('Failed to open (0x483)'))

    await openExternalWebsite(LINK)

    expect(toast.error).toHaveBeenCalledOnce()
    const shown = vi.mocked(toast.error).mock.calls[0][0] as {
      title: string
      action: { label: string; onClick: () => Promise<void> }
    }
    expect(shown.title).toBe('zhishu.link.open_failed')
    expect(shown.action.label).toBe('zhishu.link.copy')
    await shown.action.onClick()
    expect(writeText).toHaveBeenCalledExactlyOnceWith(LINK)
  })

  it('leaves the failure to the caller in the upstream build', async () => {
    const failure = new Error('Failed to open (0x483)')
    mocks.request.mockRejectedValue(failure)
    await expect(openExternalWebsite(LINK)).rejects.toBe(failure)
    expect(toast.error).not.toHaveBeenCalled()
  })
})
