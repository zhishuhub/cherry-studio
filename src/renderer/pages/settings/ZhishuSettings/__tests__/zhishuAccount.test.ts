import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { toast } from '@renderer/services/toast'
import type { Model } from '@shared/data/types/model'

const mocks = vi.hoisted(() => ({
  userName: 'lin',
  siteModels: [] as string[],
  siteAnswers: true,
  localModels: [] as string[],
  paintingDefault: null as string | null,
  status: { loggedIn: true, spendLimitReached: false },
  deleteModel: vi.fn(),
  openKeysPage: vi.fn(async () => undefined)
}))

const model = (id: string) => ({ id, apiModelId: id, name: id, isEnabled: true, capabilities: [], endpointTypes: [] })

vi.mock('@renderer/pages/settings/ProviderSettings', () => ({
  chunkArray: (items: unknown[]) => (items.length > 0 ? [items] : []),
  fetchResolvedProviderModels: async () =>
    mocks.siteAnswers ? { models: mocks.siteModels.map(model) } : new Promise(() => {}),
  resolveCreateModelEndpointTypes: () => [],
  toCreateModelDto: (_providerId: string, dto: Model) => dto
}))
vi.mock('@renderer/ipc', () => ({
  ipcApi: {
    request: async (route: string) =>
      route === 'zhishu.get_status'
        ? { site: 'https://site.test', userName: mocks.userName, ...mocks.status }
        : { model: '' }
  }
}))
vi.mock('@renderer/services/zhishuAppPage', () => ({ openZhishuKeysPage: mocks.openKeysPage }))
vi.mock('@data/DataApiService', () => ({
  dataApiService: {
    get: async (path: string) => {
      if (path === '/models') return mocks.localModels.map(model)
      return path.startsWith('/providers/') ? {} : { items: [], total: 0 }
    },
    post: async () => mocks.localModels.map(model),
    patch: async () => ({}),
    delete: async (path: string) => {
      const id = path.replace('/models/', '')
      mocks.deleteModel(id)
      mocks.localModels = mocks.localModels.filter((local) => local !== id)
    }
  }
}))
vi.mock('@data/PreferenceService', () => ({
  preferenceService: {
    getMultiple: async () => ({
      chat: 'zhishu::a',
      quick: 'zhishu::a',
      translate: 'zhishu::a',
      painting: mocks.paintingDefault,
      webdavPath: '',
      nutstorePath: '',
      selectionActions: []
    }),
    setMultiple: async () => undefined
  }
}))

import { closeZhishuSyncFailure, prepareZhishuAccount, showZhishuSyncFailure } from '../zhishuAccount'

const DAY_MS = 24 * 60 * 60 * 1000
const START = Date.UTC(2026, 11, 1)

describe('models the site stops listing', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(START)
    localStorage.clear()
    mocks.deleteModel.mockClear()
    mocks.userName = 'lin'
    mocks.localModels = ['zhishu::a', 'zhishu::b', 'zhishu::gone']
    mocks.siteModels = ['zhishu::a', 'zhishu::b']
    mocks.paintingDefault = 'zhishu::image'
  })

  afterEach(() => vi.useRealTimers())

  it('keeps one for a week, as its suppliers may only be down, and then deletes it', async () => {
    await prepareZhishuAccount()
    vi.setSystemTime(START + 6 * DAY_MS)
    await prepareZhishuAccount()
    expect(mocks.deleteModel).not.toHaveBeenCalled()

    vi.setSystemTime(START + 7 * DAY_MS)
    await prepareZhishuAccount()
    expect(mocks.deleteModel).toHaveBeenCalledExactlyOnceWith('zhishu::gone')
  })

  it('starts the week again for one that came back in between', async () => {
    await prepareZhishuAccount()
    mocks.siteModels = ['zhishu::a', 'zhishu::b', 'zhishu::gone']
    vi.setSystemTime(START + 5 * DAY_MS)
    await prepareZhishuAccount()

    mocks.siteModels = ['zhishu::a', 'zhishu::b']
    vi.setSystemTime(START + 8 * DAY_MS)
    await prepareZhishuAccount()
    expect(mocks.deleteModel).not.toHaveBeenCalled()
  })

  it('deletes the previous account’s models at once, except one still set as a default', async () => {
    await prepareZhishuAccount()
    mocks.userName = 'wang'
    mocks.paintingDefault = 'zhishu::b'
    mocks.siteModels = ['zhishu::a']
    await prepareZhishuAccount()
    expect(mocks.deleteModel).toHaveBeenCalledExactlyOnceWith('zhishu::gone')
  })

  it('deletes nothing when the site lists nothing', async () => {
    await prepareZhishuAccount()
    mocks.userName = 'wang'
    mocks.siteModels = []
    await prepareZhishuAccount()
    expect(mocks.deleteModel).not.toHaveBeenCalled()
  })
})

describe('a site that takes the request but never answers', () => {
  afterEach(() => {
    mocks.siteAnswers = true
    vi.useRealTimers()
  })

  it('does not keep a user who just signed in waiting for ever', async () => {
    vi.useFakeTimers()
    mocks.siteAnswers = false
    const failed = expect(prepareZhishuAccount()).rejects.toThrow('timed out')
    await vi.advanceTimersByTimeAsync(60_000)
    await failed
  })
})

describe('the notice that the model list could not be read', () => {
  afterEach(() => closeZhishuSyncFailure())

  it('retries by itself once when the computer is back online, and not after the notice is taken down', async () => {
    const retry = vi.fn()
    await showZhishuSyncFailure(new Error('net::ERR_INTERNET_DISCONNECTED'), retry)
    window.dispatchEvent(new Event('online'))
    window.dispatchEvent(new Event('online'))
    expect(retry).toHaveBeenCalledOnce()
    expect(toast.closeToast).toHaveBeenCalledWith('zhishu-model-sync-failed')

    await showZhishuSyncFailure(new Error('net::ERR_INTERNET_DISCONNECTED'), retry)
    closeZhishuSyncFailure()
    window.dispatchEvent(new Event('online'))
    expect(retry).toHaveBeenCalledOnce()
  })

  // The site calls the key invalid in both cases.
  const refusedKey = Object.assign(new Error('无效的令牌'), { statusCode: 401 })

  it('stays away from the login page, which says why itself when the site refused the key', async () => {
    mocks.status = { loggedIn: false, spendLimitReached: false }
    await showZhishuSyncFailure(refusedKey, vi.fn())
    await showZhishuSyncFailure(new Error('net::ERR_INTERNET_DISCONNECTED'), vi.fn())
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('does not send the user to sign in again when the site still accepts the key', async () => {
    mocks.status = { loggedIn: true, spendLimitReached: false }
    await showZhishuSyncFailure(refusedKey, vi.fn())
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ description: undefined }))
  })

  it('sends the user to raise a used-up spending limit, and tries again when they come back', async () => {
    mocks.status = { loggedIn: true, spendLimitReached: true }
    const retry = vi.fn()
    await showZhishuSyncFailure(refusedKey, retry)
    const [notice] = vi.mocked(toast.error).mock.calls[0]
    window.dispatchEvent(new Event('focus'))
    expect(retry).not.toHaveBeenCalled()

    if (typeof notice !== 'object' || !('action' in notice)) throw new Error('The notice has no button')
    void notice.action?.onClick()
    expect(mocks.openKeysPage).toHaveBeenCalledOnce()
    window.dispatchEvent(new Event('focus'))
    expect(retry).toHaveBeenCalledOnce()
  })
})
