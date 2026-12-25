import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'
import { openZhishuKeysPage } from '@renderer/services/zhishuAppPage'
import { cn } from '@renderer/utils/style'

type ZhishuSpendLimitNoticeProps = {
  /** Called before the website opens (a popover closes itself). */
  onAction?: () => void
  className?: string
}

/**
 * Zhishu build: the account's spending limit is used up. The balance can be full, so the button leads to where the
 * limit is raised, not to the top-up.
 */
export function ZhishuSpendLimitNotice({ onAction, className }: ZhishuSpendLimitNoticeProps) {
  const { t } = useTranslation()
  return (
    <div
      role="status"
      className={cn(
        'flex flex-col gap-2 rounded-md border border-warning-border bg-warning-subtle px-2 py-1.5 text-warning-subtle-foreground text-xs',
        className
      )}>
      <span>{t('zhishu.account.limit_reached')}</span>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          onAction?.()
          void openZhishuKeysPage()
        }}>
        {t('zhishu.account.raise_limit')}
      </Button>
    </div>
  )
}
