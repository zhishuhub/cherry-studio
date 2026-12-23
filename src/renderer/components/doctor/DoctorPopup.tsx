import { lazy, Suspense } from 'react'

import { loggerService } from '@logger'
import { createPopup, type PopupInjectedProps } from '@renderer/services/popup'
import { openZhishuAppPage } from '@renderer/services/zhishuAppPage'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

import type { DoctorDialogParams } from './DoctorDialog'

const logger = loggerService.withContext('DoctorPopup')
const DoctorDialog = lazy(() => import('./DoctorDialog').then((module) => ({ default: module.DoctorDialog })))

type DoctorPopupProps = DoctorDialogParams & PopupInjectedProps<Record<string, never>>

function DoctorPopupContainer(props: DoctorPopupProps) {
  return (
    <Suspense fallback={null}>
      <DoctorDialog {...props} />
    </Suspense>
  )
}

const handle = createPopup<DoctorDialogParams, Record<string, never>>(DoctorPopupContainer, { dismissResult: {} })
const DoctorPopup = {
  show: (params: DoctorDialogParams): Promise<Record<string, never>> => {
    // Problem reports upload to the upstream service; the Zhishu build sends users to the app page instead.
    if (isZhishuManaged() && params.initialPanel === 'report') {
      return openZhishuAppPage().then(
        () => ({}),
        (error: unknown) => {
          logger.warn('Opening the Zhishu app page failed', error as Error)
          return {}
        }
      )
    }
    return handle.show(params)
  }
} as const

export default DoctorPopup
