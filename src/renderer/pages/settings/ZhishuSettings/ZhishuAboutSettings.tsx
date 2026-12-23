import { Bug, MessageSquareText } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge, Button, Divider } from '@cherrystudio/ui'
import AppLogo from '@renderer/assets/images/logo.png'
import LogoAvatar from '@renderer/components/icons/LogoAvatar'
import {
  SettingGroup,
  SettingRow,
  SettingRowTitle,
  SettingsContentColumn
} from '@renderer/components/SettingsPrimitives'
import { useAppUpdateState } from '@renderer/hooks/useAppUpdateState'
import { useTheme } from '@renderer/hooks/useTheme'
import { ipcApi } from '@renderer/ipc'
import { openExternalWebsite } from '@renderer/services/website'
import { openZhishuAppPage } from '@renderer/services/zhishuAppPage'
import { isWin } from '@renderer/utils/platform'
import type { ZhishuUpdateInfo } from '@shared/ipc/schemas/zhishu'

/**
 * Settings → About for Zhishu Workbench: the version is checked against the user's site, and feedback goes to
 * the app's page on the site. Windows downloads and installs the new version in place; macOS goes to the site.
 */
export function ZhishuAboutSettings() {
  const { t } = useTranslation()
  const { theme } = useTheme()
  const [version, setVersion] = useState('')
  const [checking, setChecking] = useState(false)
  const [update, setUpdate] = useState<ZhishuUpdateInfo | null>(null)
  const { appUpdateState, checkForUpdate } = useAppUpdateState(async (releaseInfo) => {
    const { default: UpdateDialogPopup } = await import('@renderer/components/UpdateDialogPopup')
    return UpdateDialogPopup.show({ releaseInfo })
  })

  useEffect(() => {
    void ipcApi.request('app.get_info').then((info) => setVersion(info.version))
  }, [])

  const handleCheck = async () => {
    setChecking(true)
    try {
      const info = await ipcApi.request('zhishu.check_update')
      setUpdate(info)
      // Starts the in-place download; progress and the install button follow the updater state below.
      if (info.updateAvailable && isWin) void ipcApi.request('app.updater.check_for_update').catch(() => undefined)
    } catch {
      setUpdate({ current: version, latest: '', updateAvailable: false, changelog: '', pageUrl: '' })
    } finally {
      setChecking(false)
    }
  }

  let updateText = ''
  if (update?.updateAvailable) updateText = t('zhishu.about.update_available', { version: update.latest })
  else if (update?.latest) updateText = t('zhishu.about.up_to_date')
  else if (update) updateText = t('zhishu.about.check_failed')

  return (
    <SettingsContentColumn theme={theme}>
      <SettingGroup theme={theme}>
        <div className="flex flex-wrap items-center justify-between gap-3 py-1">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <LogoAvatar logo={AppLogo} size={72} className="rounded-full" alt="" />
            <div className="flex min-h-18 flex-col items-start justify-center">
              <div className="mb-1 font-bold text-foreground text-lg">{t('zhishu.app_name')}</div>
              <div className="text-muted-foreground text-sm">{t('zhishu.about.description')}</div>
              <Badge className="mt-1.5 rounded-md border-primary/20 bg-primary/10 px-1.5 py-0 text-[11px] text-primary leading-4">
                v{version}
              </Badge>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            {isWin && appUpdateState.downloaded ? (
              <Button size="sm" onClick={() => void checkForUpdate()}>
                {t('zhishu.about.install')}
              </Button>
            ) : isWin && appUpdateState.downloading ? (
              <Button size="sm" variant="outline" loading disabled>
                {t('zhishu.about.downloading', { progress: Math.round(appUpdateState.downloadProgress) })}
              </Button>
            ) : update?.updateAvailable ? (
              <Button size="sm" onClick={() => void openExternalWebsite(update.pageUrl)}>
                {t('zhishu.about.download')}
              </Button>
            ) : (
              <Button size="sm" variant="outline" loading={checking} onClick={() => void handleCheck()}>
                {t('settings.about.checkUpdate.label')}
              </Button>
            )}
            {updateText && <span className="text-muted-foreground text-xs">{updateText}</span>}
          </div>
        </div>
      </SettingGroup>

      <SettingGroup theme={theme}>
        <SettingRow className="gap-3">
          <SettingRowTitle className="gap-2.5">
            <MessageSquareText className="size-4.5" />
            {t('zhishu.about.feedback')}
          </SettingRowTitle>
          <Button size="sm" variant="outline" onClick={() => void openZhishuAppPage()}>
            {t('zhishu.about.feedback_button')}
          </Button>
        </SettingRow>
        <Divider className="my-3" />
        <SettingRow className="gap-3">
          <SettingRowTitle className="gap-2.5">
            <Bug className="size-4.5" />
            {t('settings.about.debug.title')}
          </SettingRowTitle>
          <Button size="sm" variant="outline" onClick={() => void ipcApi.request('system.toggle_dev_tools')}>
            {t('settings.about.debug.open')}
          </Button>
        </SettingRow>
      </SettingGroup>
    </SettingsContentColumn>
  )
}
