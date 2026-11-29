import { ipcApi } from '@renderer/ipc'
import { openExternalWebsite } from '@renderer/services/website'
import { ZHISHU_APP_KEY } from '@shared/data/presets/zhishu'

async function openSitePage(path: string): Promise<void> {
  const { site } = await ipcApi.request('zhishu.get_status', { verify: false })
  await openExternalWebsite(`${site}${path}`)
}

/** Opens this app's page on the signed-in site, where users download new versions and leave feedback. */
export function openZhishuAppPage(): Promise<void> {
  return openSitePage(`/apps/${ZHISHU_APP_KEY}`)
}

/** Opens the wallet page on the signed-in site, where users top up their balance. */
export function openZhishuWalletPage(): Promise<void> {
  return openSitePage('/wallet')
}

/** The site's usage records: what each request actually cost. */
export function openZhishuUsageLogs(): Promise<void> {
  return openSitePage('/usage-logs')
}
