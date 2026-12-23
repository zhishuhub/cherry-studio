import type { MouseEvent } from 'react'

import { loggerService } from '@logger'
import i18n from '@renderer/i18n/resolver'
import { ipcApi } from '@renderer/ipc'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

const logger = loggerService.withContext('website')

export async function openExternalWebsite(url: string): Promise<void> {
  try {
    await ipcApi.request('system.shell.open_external_website', url)
  } catch (error) {
    if (!isZhishuManaged()) throw error
    logger.warn('Opening a link in the browser failed', error as Error)
    await offerLinkCopy(url)
  }
}

/** Zhishu build: Windows refuses links when no default browser is set; a click must not end in nothing. */
async function offerLinkCopy(url: string): Promise<void> {
  // Imported late: the toast service opens links itself.
  const { toast } = await import('@renderer/services/toast')
  toast.error({
    title: i18n.t('zhishu.link.open_failed'),
    description: i18n.t('zhishu.link.open_failed_hint'),
    action: {
      label: i18n.t('zhishu.link.copy'),
      onClick: async () => {
        await navigator.clipboard.writeText(url)
        toast.success(i18n.t('common.copied'))
      }
    }
  })
}

export function openExternalWebsiteFromLink(event: MouseEvent<HTMLAnchorElement>): void {
  if (event.type === 'auxclick' && event.button !== 1) return
  event.preventDefault()
  void openExternalWebsite(event.currentTarget.href)
}
