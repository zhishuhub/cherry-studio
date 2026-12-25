import { app, net } from 'electron'

import { loggerService } from '@logger'
import { ZHISHU_APP_KEY } from '@shared/data/presets/zhishu'

import { zhishuAccountService } from './ZhishuAccountService'

const logger = loggerService.withContext('zhishuUserReport')
const SEND_TIMEOUT_MS = 20_000
// The site's names for the platforms, as in the automatic reports.
const SITE_PLATFORMS: Partial<Record<NodeJS.Platform, string>> = { win32: 'windows', darwin: 'macos', linux: 'linux' }

/**
 * Sends an error the user chose to tell us about. Unlike the automatic reports it is not deduplicated or capped here;
 * the site drops what goes over its hourly limit and still answers with success, so its answer is read.
 * @returns whether the site kept the report.
 */
export async function sendZhishuUserReport(report: { message: string; detail: string }): Promise<boolean> {
  const access = zhishuAccountService.getRelayAccess()
  if (!access) return false
  try {
    const response = await net.fetch(`${zhishuAccountService.getStatus().site}/api/apps/connect/error-report`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${access.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app_key: ZHISHU_APP_KEY,
        version: app.getVersion(),
        platform: `${SITE_PLATFORMS[process.platform] ?? process.platform}_${process.arch}`,
        kind: 'user_report',
        message: report.message,
        detail: report.detail
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS)
    })
    const result = (await response.json()) as { success?: boolean; data?: { accepted?: boolean } | null }
    const accepted = response.ok && result.success === true && result.data?.accepted === true
    if (!accepted) logger.warn('The site did not keep the user report', { status: response.status })
    return accepted
  } catch (error) {
    logger.warn('Sending the user report failed', error as Error)
    return false
  }
}
