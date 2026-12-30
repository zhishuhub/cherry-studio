import { application } from '@application'
import { zhishuAccountService } from '@main/services/zhishu/ZhishuAccountService'
import { suggestBackupDir, turnOnAutoBackup } from '@main/services/zhishu/zhishuAutoBackup'
import { saveToDesktop } from '@main/services/zhishu/zhishuSaveToDesktop'
import {
  getZhishuSkillCatalog,
  reportZhishuSkillInstall,
  searchZhishuSkills
} from '@main/services/zhishu/zhishuSkillCatalog'
import { isInTaskFolder, listZhishuTaskFiles } from '@main/services/zhishu/zhishuTaskFiles'
import { sendZhishuUserReport } from '@main/services/zhishu/zhishuUserReport'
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
  'zhishu.has_running_tasks': async () => application.get('RuntimeActivityService').hasActiveTasks(),
  'zhishu.check_update': () => zhishuAccountService.checkUpdate(),
  'zhishu.get_balance': () => zhishuAccountService.getBalance(),
  'zhishu.get_spend': () => zhishuAccountService.getSpend(),
  'zhishu.get_topup_info': () => zhishuAccountService.getTopUpInfo(),
  'zhishu.phone_available': async () => (await zhishuAccountService.getRelayGrant()) !== null,
  'zhishu.get_setup_gift': () => zhishuAccountService.getSetupGift(),
  'zhishu.claim_setup_gift': () => zhishuAccountService.claimSetupGift(),
  'zhishu.get_checkin': () => zhishuAccountService.getCheckin(),
  'zhishu.check_in': () => zhishuAccountService.checkIn(),
  'zhishu.get_skill_catalog': () => getZhishuSkillCatalog(),
  'zhishu.report_skill_install': ({ id }) => reportZhishuSkillInstall(id),
  'zhishu.search_skills': ({ query }) => searchZhishuSkills(query),
  'zhishu.get_image_key': () => zhishuAccountService.getImageKey(),
  'zhishu.get_tool_key': ({ tool }) => zhishuAccountService.getToolKey(tool),
  'zhishu.suggest_backup_dir': () => suggestBackupDir(),
  'zhishu.turn_on_auto_backup': ({ dir }) => turnOnAutoBackup(dir),
  'zhishu.list_task_files': (query) => listZhishuTaskFiles(query),
  'zhishu.is_in_task_folder': ({ path, folder }) => isInTaskFolder(path, folder),
  'zhishu.save_to_desktop': ({ path }) => saveToDesktop(path),
  'zhishu.report_error': async ({ message, detail }) =>
    application.getOptional('ZhishuErrorReportService')?.report({ kind: 'renderer_error', message, detail }),
  'zhishu.report_painting_failure': async (report) =>
    application.getOptional('ZhishuErrorReportService')?.reportPaintingFailure(report),
  'zhishu.send_user_report': (report) => sendZhishuUserReport(report)
}
