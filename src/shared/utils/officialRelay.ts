import { isZhishuManaged } from '@shared/data/presets/zhishu'

export const OFFICIAL_RELAY_ORIGINS = {
  cn: 'https://cherry-studio-relay.cherryai.com.cn',
  global: 'https://cherry-studio-relay.cherryai.com'
} as const

export function isOfficialRelayOrigin(origin: string) {
  // The Zhishu build only ever connects to the relay its site names.
  return isZhishuManaged() || Object.values<string>(OFFICIAL_RELAY_ORIGINS).includes(origin)
}
