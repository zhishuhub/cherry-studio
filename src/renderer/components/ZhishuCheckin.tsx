import { CalendarCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button, DropdownMenuItem } from '@cherrystudio/ui'
import { useZhishuCheckin, zhishuNoRewardKey } from '@renderer/hooks/useZhishuCheckin'
import { cn } from '@renderer/utils/style'

/** "$0.50" → "$0.5", "$3.00" → "$3": seven amounts share one narrow row. */
const shortAmount = (amount: string) => amount.replace(/\.0+$|(\.\d*[1-9])0+$/, '$1')

/** Zhishu build, in the balance card: the 7 days of this round and the button to check in today. */
export function ZhishuCheckinPanel() {
  const { t } = useTranslation()
  const { checkin, signing, checkIn } = useZhishuCheckin()
  if (!checkin) return null

  const { checkedInToday, cycleDay, rewards, streak, todayReward, blockReason } = checkin
  const today = rewards[cycleDay - 1]
  const tomorrow = rewards[cycleDay % rewards.length]
  const summary = tomorrow
    ? t('zhishu.checkin.streak_next', { days: streak, amount: shortAmount(tomorrow) })
    : t('zhishu.checkin.streak', { days: streak })

  return (
    <div className="mt-2.5">
      <ol className="grid grid-cols-7 gap-1" aria-label={t('zhishu.checkin.rewards')}>
        {rewards.map((reward, index) => {
          const day = index + 1
          const isToday = day === cycleDay
          const done = day < cycleDay || (isToday && checkedInToday)
          return (
            <li
              key={day}
              aria-current={isToday ? 'date' : undefined}
              className={cn(
                'min-w-0 rounded-md border border-border-subtle py-1 text-center text-[11px] leading-4 tabular-nums',
                done && 'border-transparent bg-primary/10 text-primary',
                isToday && !checkedInToday && 'border-primary ring-1 ring-primary'
              )}>
              <span className={cn('block truncate', !done && 'text-muted-foreground')}>
                {isToday && !checkedInToday ? t('zhishu.checkin.today') : t('zhishu.checkin.day', { day })}
              </span>
              <span className={cn('block truncate', isToday && blockReason && 'line-through')}>
                {shortAmount(reward) || '—'}
              </span>
            </li>
          )
        })}
      </ol>
      {checkedInToday ? (
        <p role="status" className="mt-2 text-center text-primary">
          {!todayReward && blockReason ? t(zhishuNoRewardKey(blockReason)) : summary}
        </p>
      ) : (
        <Button size="sm" className="mt-2 w-full" loading={signing} onClick={() => void checkIn()}>
          {today ? t('zhishu.checkin.sign_reward', { amount: today }) : t('zhishu.checkin.sign')}
        </Button>
      )}
    </div>
  )
}

/** Zhishu build, a row of the account menu: check in with one click; the menu stays open and shows the result. */
export function ZhishuCheckinMenuRow() {
  const { t } = useTranslation()
  const { checkin, signing, checkIn } = useZhishuCheckin()
  if (!checkin) return null

  const icon = <CalendarCheck className="!text-muted-foreground size-4 shrink-0" aria-hidden />

  if (checkin.checkedInToday)
    return (
      <div className="flex h-8 min-h-8 items-center gap-2 px-2 text-[13px] leading-5">
        {icon}
        <span className="min-w-0 flex-1 truncate text-left">{t('zhishu.checkin.signed')}</span>
        <span className="shrink-0 text-muted-foreground">
          {t('zhishu.checkin.streak_short', { days: checkin.streak })}
        </span>
      </div>
    )

  const today = checkin.rewards[checkin.cycleDay - 1]
  return (
    <DropdownMenuItem
      className="h-8 min-h-8 gap-2 bg-primary/10 py-0 focus:bg-primary/15"
      disabled={signing}
      onSelect={(event) => {
        event.preventDefault()
        void checkIn()
      }}>
      {icon}
      <span className="min-w-0 flex-1 truncate text-left">{t('zhishu.checkin.sign')}</span>
      {today && <span className="shrink-0 font-medium text-primary tabular-nums">+{today}</span>}
    </DropdownMenuItem>
  )
}
