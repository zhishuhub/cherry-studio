import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ZhishuSetupGift } from '@shared/ipc/schemas/zhishu'
import { ZHISHU_MODEL_BUSY_MESSAGE } from '@shared/utils/zhishuSiteError'

const mocks = vi.hoisted(() => ({ request: vi.fn() }))

vi.mock('@renderer/services/toast', (importOriginal) => importOriginal())
vi.mock('@cherrystudio/ui', async () => import('@cherrystudio/ui/components/primitives/toast'))
vi.mock('@renderer/services/mainWindowNavigation', () => ({ openRoute: vi.fn(), openSettingsTab: vi.fn() }))
vi.mock('@renderer/ipc', () => ({ ipcApi: { request: mocks.request } }))
vi.mock('@renderer/i18n/resolver', () => ({ default: { t: (key: string) => key } }))

import { toast } from '../toast'
import { rememberZhishuTeamMember } from '../zhishuAppPage'
import { rememberZhishuSetupGift } from '../zhishuOutOfBalance'

const GIFT: ZhishuSetupGift = { status: 'available', amountDisplay: '$5.00', deadline: 0 }
const provider = { id: 'zhishu', name: '智枢' }
const outOfBalance = { name: 'AI_APICallError', message: '用户额度不足, 剩余额度: ＄0.00', statusCode: 403 }

const shown = (key: string) => toast.getToastQueue().toasts.find((item) => item.key === key)

describe('error toasts in the Zhishu build', () => {
  beforeEach(() => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    mocks.request.mockReset()
  })
  afterEach(() => {
    toast.closeAll()
    rememberZhishuTeamMember(null)
    rememberZhishuSetupGift(null)
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
  })

  it('names the model without the one provider in front of it', () => {
    const key = toast.errorFromException(outOfBalance, { provider, modelName: 'GPT-6' })
    expect(shown(key)?.description).toBe('GPT-6')
  })

  it('offers to top up, also when a coding tool names no provider', () => {
    const key = toast.errorFromException(outOfBalance)
    expect(shown(key)).toMatchObject({
      title: 'error.diagnosis.quota',
      action: { label: 'zhishu.account.recharge' }
    })
  })

  it('sends a team member to the admin, without a button that would not help', () => {
    rememberZhishuTeamMember(true)
    expect(shown(toast.errorFromException(outOfBalance, { provider }))).toMatchObject({
      title: 'zhishu.error.quota_team',
      action: undefined
    })
  })

  it('offers a gift still to be claimed before asking for money, and turns to "received" in place', async () => {
    rememberZhishuSetupGift(GIFT)
    mocks.request.mockResolvedValue({ ...GIFT, status: 'claimed' })
    const key = toast.errorFromException(outOfBalance, { provider })
    expect(shown(key)).toMatchObject({ title: 'zhishu.error.quota_gift', action: { label: 'zhishu.gift.chip' } })

    await shown(key)?.action?.onClick()
    expect(mocks.request).toHaveBeenCalledExactlyOnceWith('zhishu.claim_setup_gift')
    expect(shown(key)).toMatchObject({ type: 'success', title: 'zhishu.gift.claimed' })
  })

  it('offers another try when a model refused a sign-in that still works', () => {
    const key = toast.errorFromException(
      { name: 'AI_APICallError', message: ZHISHU_MODEL_BUSY_MESSAGE, statusCode: 401 },
      { provider, actions: { retry: vi.fn() } }
    )
    expect(shown(key)).toMatchObject({ title: 'zhishu.error.model_busy', action: { label: 'toast.error.retry' } })
  })
})
