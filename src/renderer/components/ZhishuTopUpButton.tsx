import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'
import { useZhishuSetupGift } from '@renderer/hooks/useZhishuSetupGift'
import { openZhishuRecharge } from '@renderer/services/zhishuAppPage'
import { zhishuOutOfBalance } from '@renderer/services/zhishuOutOfBalance'

/** Zhishu build: gets an account out of balance going again — the new user gift while it waits, else the top-up page. */
export function ZhishuTopUpButton() {
  const { t } = useTranslation()
  const { gift, claiming, claim } = useZhishuSetupGift(true)
  const { labelKey, claimsGift, amount } = zhishuOutOfBalance(gift)
  if (!labelKey) return null
  return (
    <Button
      type="button"
      size="sm"
      loading={claiming}
      onClick={() => void (claimsGift ? claim() : openZhishuRecharge())}>
      {t(labelKey, { amount })}
    </Button>
  )
}
