import { type ReactNode, useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'

import { Button, FieldLabel, Switch } from '@cherrystudio/ui'
import { useSharedCacheValue } from '@data/hooks/useCache'
import { SettingRow } from '@renderer/components/SettingsPrimitives'
import { ipcApi } from '@renderer/ipc'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

import type { useRelayPreferences } from './useRelayPreferences'

type RelayPreferences = ReturnType<typeof useRelayPreferences>

/** Why phones can't get through right now, as a copy key; undefined while there is nothing to say. */
function usePhoneAccessProblem(enabled: boolean): string | undefined {
  const status = useSharedCacheValue('feature.remote_access.relay_status')?.status
  if (!enabled) return undefined
  if (status === 'entitlement_required') return 'zhishu.phone.unsupported'
  if (status === 'unavailable') return 'zhishu.phone.unreachable'
  return undefined
}

/** Zhishu build: on a site without phone access, says so before the user installs the phone app. */
export function ZhishuPhoneAvailable({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const { data: isAvailable } = useSWR(
    isZhishuManaged() ? 'zhishu.phone_available' : null,
    () => ipcApi.request('zhishu.phone_available'),
    { shouldRetryOnError: false }
  )
  if (isAvailable !== false) return children
  return <p className="m-0 px-4 text-sm leading-6 text-muted-foreground">{t('zhishu.phone.unsupported')}</p>
}

/**
 * Zhishu build, before the first phone is paired: one button that switches phone access on and shows the code as soon
 * as the site's relay is connected. Upstream offers a Cherry account, a relay of one's own and the local network here.
 */
export function ZhishuPhonePairing({
  preferences,
  isReady,
  isBlocked,
  onScan
}: {
  preferences: RelayPreferences
  isReady: boolean
  isBlocked: boolean
  onScan: () => void
}) {
  const { t } = useTranslation()
  const { enabled } = preferences.values
  const problem = usePhoneAccessProblem(enabled)
  const [isWaiting, setIsWaiting] = useState(false)

  useEffect(() => {
    if (!isWaiting || !isReady) return
    setIsWaiting(false)
    onScan()
  }, [isWaiting, isReady, onScan])

  const start = async () => {
    setIsWaiting(true)
    if (!enabled && !(await preferences.save({ enabled: true }))) setIsWaiting(false)
  }

  return (
    <div className="flex flex-col items-start gap-4">
      <p className="m-0 text-sm leading-6 text-muted-foreground">{t('zhishu.phone.pair_hint')}</p>
      <Button size="lg" loading={isWaiting && !problem} disabled={isBlocked} onClick={() => void start()}>
        {t('zhishu.phone.show_code')}
      </Button>
      {problem && (
        <p role="status" className="m-0 text-sm text-warning">
          {t(problem)}
        </p>
      )}
    </div>
  )
}

/** Zhishu build, once a phone is paired: the one switch that lets phones in. */
export function ZhishuPhoneAccessSwitch({ preferences, isReady }: { preferences: RelayPreferences; isReady: boolean }) {
  const { t } = useTranslation()
  const switchId = useId()
  const { enabled } = preferences.values
  const problem = usePhoneAccessProblem(enabled)

  return (
    <SettingRow>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <FieldLabel htmlFor={switchId}>{t('zhishu.phone.access')}</FieldLabel>
          {enabled && (
            <span aria-live="polite" className="min-w-0 text-xs">
              {isReady ? (
                <span className="inline-flex items-center gap-1.5 text-success">
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-success" />
                  {t('zhishu.phone.connected')}
                </span>
              ) : (
                <span className={problem ? 'text-warning' : 'text-muted-foreground'}>
                  {t(problem ?? 'zhishu.phone.connecting')}
                </span>
              )}
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{t('zhishu.phone.access_hint')}</p>
      </div>
      <Switch
        id={switchId}
        size="sm"
        checked={enabled}
        loading={preferences.isSaving}
        disabled={preferences.isSaving}
        aria-label={t('zhishu.phone.access')}
        onCheckedChange={(next) => void preferences.save({ enabled: next })}
      />
    </SettingRow>
  )
}
