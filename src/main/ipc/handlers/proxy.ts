import { application } from '@application'
import { zhishuAccountService } from '@main/services/zhishu/ZhishuAccountService'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import type { proxyRequestSchemas } from '@shared/ipc/schemas/proxy'
import type { IpcHandlersFor } from '@shared/ipc/types'

/** The Zhishu build only talks to the account's site, so that is what the proxy has to reach. */
function zhishuTestTarget(): string | undefined {
  const site = isZhishuManaged() ? zhishuAccountService.ownSite() : null
  return site ? `${site}/api/status` : undefined
}

export const proxyHandlers: IpcHandlersFor<typeof proxyRequestSchemas> = {
  'proxy.test_connection': async (request) =>
    application.get('ProxyService').testConnection({ ...request, target: zhishuTestTarget() })
}
