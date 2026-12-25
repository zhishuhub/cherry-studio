import type { TFunction } from 'i18next'
import { afterEach, expect, it, vi } from 'vitest'

import {
  ZHISHU_ACCOUNT_CHANGED_CANCEL_REASON,
  ZHISHU_ACCOUNT_CHANGED_SKIP_REASON,
  ZHISHU_CATCH_UP_SKIP_REASON,
  ZHISHU_SIGNED_OUT_SKIP_REASON,
  ZHISHU_SPEND_LIMIT_SKIP_REASON
} from '@shared/data/presets/zhishuTasks'

import { zhishuTaskRunDetail } from '../zhishuTaskRunDetail'

const t = ((key: string) => key) as unknown as TFunction
const detail = (reasonCode: string | null, error: string | null = null) => zhishuTaskRunDetail({ reasonCode, error }, t)

afterEach(() => vi.unstubAllGlobals())

it('names the reasons the general wording gets wrong and leaves the others to it', () => {
  vi.stubGlobal('__ZHISHU_MANAGED__', true)
  expect(detail('timeout', 'Task timed out after 30 minute(s)')).toBe('zhishu.tasks.timed_out')
  expect(detail(ZHISHU_SIGNED_OUT_SKIP_REASON)).toBe('zhishu.tasks.signed_out')
  expect(detail(ZHISHU_ACCOUNT_CHANGED_SKIP_REASON)).toBe('zhishu.tasks.account_changed')
  expect(detail(ZHISHU_SPEND_LIMIT_SKIP_REASON)).toBe('zhishu.tasks.spend_limit')
  expect(detail(ZHISHU_CATCH_UP_SKIP_REASON)).toBe('zhishu.tasks.catch_up_not_needed')
  // The job runtime puts its own words around the reason of a run that was going.
  expect(detail(null, `Job cancelled: ${ZHISHU_ACCOUNT_CHANGED_CANCEL_REASON}`)).toBe('zhishu.tasks.account_changed')
  expect(detail('owner-disabled')).toBeNull()
  expect(detail(null)).toBeNull()
})

it('stays out of the upstream build', () => {
  expect(detail('timeout')).toBeNull()
})
