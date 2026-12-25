import type { TFunction } from 'i18next'

import type { AgentTaskRunListItem } from '@shared/data/api/schemas/agents'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import {
  ZHISHU_ACCOUNT_CHANGED_CANCEL_REASON,
  ZHISHU_ACCOUNT_CHANGED_SKIP_REASON,
  ZHISHU_CATCH_UP_SKIP_REASON,
  ZHISHU_SIGNED_OUT_SKIP_REASON,
  ZHISHU_SPEND_LIMIT_SKIP_REASON
} from '@shared/data/presets/zhishuTasks'

/**
 * Why a run of a scheduled task stopped or never started, in the Zhishu build's words; null for every other reason.
 * Without it a run stopped at its time limit reads as a network problem, and a skipped one shows raw English.
 */
export function zhishuTaskRunDetail(
  { reasonCode, error }: Pick<AgentTaskRunListItem, 'reasonCode' | 'error'>,
  t: TFunction
): string | null {
  if (!isZhishuManaged()) return null
  // A cancelled run has no reason code, only the text it was cancelled with.
  if (error?.includes(ZHISHU_ACCOUNT_CHANGED_CANCEL_REASON)) return t('zhishu.tasks.account_changed')
  switch (reasonCode) {
    case 'timeout':
      return t('zhishu.tasks.timed_out')
    case ZHISHU_SIGNED_OUT_SKIP_REASON:
      return t('zhishu.tasks.signed_out')
    case ZHISHU_ACCOUNT_CHANGED_SKIP_REASON:
      return t('zhishu.tasks.account_changed')
    case ZHISHU_SPEND_LIMIT_SKIP_REASON:
      return t('zhishu.tasks.spend_limit')
    case ZHISHU_CATCH_UP_SKIP_REASON:
      return t('zhishu.tasks.catch_up_not_needed')
    default:
      return null
  }
}
