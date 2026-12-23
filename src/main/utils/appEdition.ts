import { isZhishuManaged } from '@shared/data/presets/zhishu'
import type { AppEdition } from '@shared/types/appEdition'

export function getPackageEdition(): AppEdition {
  return 'global'
}

/** Must match electron-builder.zhishu.config.cjs `appId` so Windows groups windows and notifications correctly. */
const ZHISHU_APPLICATION_ID = 'com.zhishuhub.studio'

export function getApplicationId(): string {
  if (isZhishuManaged()) return ZHISHU_APPLICATION_ID
  return 'com.kangfenmao.CherryStudio'
}
