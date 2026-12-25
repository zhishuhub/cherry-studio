import { MockUsePreferenceUtils } from '@test-mocks/renderer/usePreference'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ButtonHTMLAttributes } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { rememberZhishuTeamMember } from '@renderer/services/zhishuAppPage'
import type { SerializedError } from '@renderer/types/error'
import type { ZhishuSetupGift } from '@shared/ipc/schemas/zhishu'

import type { MessageListActions, MessageListItem } from '../../types'

const mocks = vi.hoisted(() => ({
  actions: {} as MessageListActions,
  recovery: vi.fn(),
  gift: undefined as ZhishuSetupGift | undefined,
  claim: vi.fn()
}))

vi.mock('@renderer/ipc', () => ({ ipcApi: { request: vi.fn() } }))
vi.mock('@renderer/hooks/useZhishuSetupGift', () => ({
  useZhishuSetupGift: () => ({ gift: mocks.gift, claiming: false, claim: mocks.claim })
}))
vi.mock('@renderer/i18n/resolver', () => ({ default: { t: (key: string) => key } }))
vi.mock('@cherrystudio/ui', () => ({
  Button: ({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) => <button {...props}>{children}</button>
}))
vi.mock('react-i18next', () => ({
  Trans: ({ i18nKey }: { i18nKey: string }) => <>{i18nKey}</>,
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'zh-CN', exists: (key: string) => key === 'error.durable_sqlite_failed' }
  })
}))
vi.mock('../../MessageListProvider', () => ({ useMessageListActions: () => mocks.actions }))
vi.mock('../ZhishuErrorActions', () => ({
  ZhishuErrorActions: (props: object) => {
    mocks.recovery(props)
    return null
  }
}))

import ErrorBlock from '../ErrorBlock'

const message: MessageListItem = {
  id: 'message-1',
  role: 'assistant',
  topicId: 'topic-1',
  createdAt: '2026-01-01T00:00:00.000Z',
  status: 'error',
  modelId: 'zhishu::gpt'
}
const show = (error: Record<string, unknown>) =>
  render(
    <ErrorBlock
      partId="part-1"
      error={{ name: 'AI_APICallError', stack: null, ...error } as unknown as SerializedError}
      message={message}
    />
  )

describe('ErrorBlock in the Zhishu build', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    MockUsePreferenceUtils.resetMocks()
    MockUsePreferenceUtils.setPreferenceValue('app.privacy.data_collection.enabled', true)
    mocks.actions = { diagnoseMessageError: vi.fn(), navigateErrorTarget: vi.fn() }
    mocks.gift = undefined
  })
  afterEach(() => {
    rememberZhishuTeamMember(null)
    vi.stubGlobal('__ZHISHU_MANAGED__', false)
  })

  it('never asks another model about the error, which would bill the user', () => {
    show({ message: 'something new' })
    expect(screen.getByText('error.diagnosis.unknown')).toBeVisible()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('leaves out the sign-in advice of a 401 or 403 when the site names the real cause', () => {
    show({ message: '用户已被封禁', statusCode: 403 })
    expect(screen.getByText('zhishu.error.account_disabled')).toBeVisible()
    expect(screen.queryByText(/error\.http\.403/)).not.toBeInTheDocument()
  })

  it('gives the advice for an HTTP status only when it fits the cause', () => {
    const { unmount } = show({ message: '该令牌无权使用模型', statusCode: 403 })
    expect(screen.getByText(/error\.http\.403/)).toBeVisible()
    unmount()

    show({ message: '用户额度不足', statusCode: 403 })
    expect(screen.queryByText(/error\.http\.403/)).not.toBeInTheDocument()
  })

  it('names a full disk behind a local record that could not be saved', () => {
    show({
      message: '[SQLITE_FULL] database or disk is full',
      errorSource: 'local',
      i18nKey: 'durable_sqlite_failed'
    })
    expect(screen.getByText('zhishu.error.disk_full')).toBeVisible()
  })

  it('tells the buttons when the card already shows the top-up', () => {
    show({ message: '用户额度不足', statusCode: 403 })
    expect(screen.getByRole('button', { name: 'zhishu.account.recharge' })).toBeVisible()
    expect(mocks.recovery).toHaveBeenLastCalledWith(expect.objectContaining({ hasOwnButton: true }))
  })

  it('offers a new user gift still to be claimed before asking for money', async () => {
    mocks.gift = { status: 'available', amountDisplay: '$5.00', deadline: 0 }
    show({ message: '用户额度不足', statusCode: 403 })
    expect(screen.getByText('zhishu.error.quota_gift')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'zhishu.account.recharge' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'zhishu.gift.chip' }))
    expect(mocks.claim).toHaveBeenCalledOnce()
  })

  it('sends a team member to the admin, without a button that would not help', () => {
    rememberZhishuTeamMember(true)
    show({ message: '用户额度不足', statusCode: 403 })
    expect(screen.getByText('zhishu.error.quota_team')).toBeVisible()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
