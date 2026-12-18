import { application } from '@application'
import { zhishuAccountService } from '@main/services/zhishu/ZhishuAccountService'
import {
  getZhishuSkillCatalog,
  reportZhishuSkillInstall,
  searchZhishuSkills
} from '@main/services/zhishu/zhishuSkillCatalog'
import type { zhishuRequestSchemas } from '@shared/ipc/schemas/zhishu'
import type { IpcHandlersFor } from '@shared/ipc/types'

/** Zhishu account handlers. Thin adapter over `zhishuAccountService`. */
export const zhishuHandlers: IpcHandlersFor<typeof zhishuRequestSchemas> = {
  'zhishu.get_status': async ({ verify }) =>
    verify ? zhishuAccountService.verifyStatus() : zhishuAccountService.getStatus(),
  'zhishu.login': ({ site }) => zhishuAccountService.login(site),
  'zhishu.password_login': ({ site, username, password }) =>
    zhishuAccountService.passwordLogin(site, username, password),
  'zhishu.code_login': ({ code }) => zhishuAccountService.codeLogin(code),
  'zhishu.read_login_code': async () => zhishuAccountService.readLoginCode(),
  'zhishu.cancel_login': async () => zhishuAccountService.cancelLogin(),
  'zhishu.logout': async () => zhishuAccountService.logout(),
  'zhishu.check_update': () => zhishuAccountService.checkUpdate(),
  'zhishu.get_balance': () => zhishuAccountService.getBalance(),
  'zhishu.get_spend': () => zhishuAccountService.getSpend(),
  'zhishu.get_topup_info': () => zhishuAccountService.getTopUpInfo(),
  'zhishu.create_topup_order': ({ method, packageId }) => zhishuAccountService.createTopUpOrder(method, packageId),
  'zhishu.get_topup_order': ({ method, tradeNo }) => zhishuAccountService.getTopUpOrder(method, tradeNo),
  'zhishu.get_setup_gift': () => zhishuAccountService.getSetupGift(),
  'zhishu.claim_setup_gift': () => zhishuAccountService.claimSetupGift(),
  'zhishu.get_skill_catalog': () => getZhishuSkillCatalog(),
  'zhishu.report_skill_install': ({ id }) => reportZhishuSkillInstall(id),
  'zhishu.search_skills': ({ query }) => searchZhishuSkills(query),
  'zhishu.get_image_key': () => zhishuAccountService.getImageKey(),
  'zhishu.get_tool_key': ({ tool }) => zhishuAccountService.getToolKey(tool),
  'zhishu.report_error': async ({ message, detail }) =>
    application.getOptional('ZhishuErrorReportService')?.report({ kind: 'renderer_error', message, detail })
}
