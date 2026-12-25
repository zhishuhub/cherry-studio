import { ipcApi } from '@renderer/ipc'
import { openExternalWebsite } from '@renderer/services/website'
import { ZHISHU_APP_KEY, ZHISHU_MANUAL_PATH } from '@shared/data/presets/zhishu'

async function openSitePage(path: string): Promise<void> {
  const { site } = await ipcApi.request('zhishu.get_status', { verify: false })
  await openExternalWebsite(`${site}${path}`)
}

/** Opens this app's page on the signed-in site, where users download new versions and leave feedback. */
export function openZhishuAppPage(): Promise<void> {
  return openSitePage(`/apps/${ZHISHU_APP_KEY}`)
}

/** Opens the user manual on the signed-in site. */
export function openZhishuManual(): Promise<void> {
  return openSitePage(ZHISHU_MANUAL_PATH)
}

/** Opens the wallet page on the signed-in site, where users top up their balance. */
export function openZhishuWalletPage(): Promise<void> {
  return openSitePage('/wallet')
}

/** Opens the keys page on the signed-in site, where the spending limit is raised and other computers are signed out. */
export function openZhishuKeysPage(): Promise<void> {
  return openSitePage('/keys')
}

/** Top-up: the wallet page on the account's own site (paid there, not in the app). */
export function openZhishuRecharge(): Promise<void> {
  return openZhishuWalletPage()
}

// Whether the signed-in account is a team member (who can't top up), as last read with its balance; null until then.
let knownTeamMember: boolean | null = null

/** Called by the balance hook whenever the balance is read; `null` forgets it (signed out, or not read yet). */
export function rememberZhishuTeamMember(teamMember: boolean | null): void {
  knownTeamMember = teamMember
}

/** The account is known to be a team member; false when it is not or its balance has not been read yet. */
export function isZhishuTeamMember(): boolean {
  return knownTeamMember === true
}

/** The site's usage records: what each request actually cost. */
export function openZhishuUsageLogs(): Promise<void> {
  return openSitePage('/usage-logs')
}
