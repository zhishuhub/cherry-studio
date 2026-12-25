import { Bot, Gift, ImageIcon, MessageSquare, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@cherrystudio/ui'
import { usePersistCache } from '@data/hooks/useCache'
import { preferenceService } from '@data/PreferenceService'
import { useZhishuSetupGift } from '@renderer/hooks/useZhishuSetupGift'
import { openRoute } from '@renderer/services/mainWindowNavigation'
import { isWin } from '@renderer/utils/platform'

const STARTS = [
  {
    route: '/app/agents',
    icon: Bot,
    title: 'zhishu.welcome.agent_title',
    description: 'zhishu.welcome.agent_description'
  },
  {
    route: '/app/chat',
    icon: MessageSquare,
    title: 'zhishu.welcome.chat_title',
    description: 'zhishu.welcome.chat_description'
  },
  {
    route: '/app/paintings',
    icon: ImageIcon,
    title: 'zhishu.welcome.paint_title',
    description: 'zhishu.welcome.paint_description'
  },
  {
    route: '/app/marketplace',
    icon: Sparkles,
    title: 'zhishu.welcome.skills_title',
    description: 'zhishu.welcome.skills_description'
  }
] as const

/** Shown once on this computer after signing in: the new user gift when there is one to claim, and where to start. */
export default function ZhishuWelcome() {
  const { t } = useTranslation()
  const [seen, setSeen] = usePersistCache('zhishu.welcome.seen')
  const { gift, claiming, claim } = useZhishuSetupGift(!seen)
  const [askedForGift, setAskedForGift] = useState(false)
  if (seen) return null

  // One claimed earlier, on the website say, is no news here; one claimed in this window stays, now as received.
  const shownGift = gift?.status === 'available' || (askedForGift && gift?.status === 'claimed') ? gift : undefined

  const start = (route?: string) => {
    setSeen(true)
    // The selection assistant is on from the start; macOS first needs an accessibility grant, so there it stays opt-in.
    if (isWin) void preferenceService.set('feature.selection.enabled', true)
    if (route) openRoute(route)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && start()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('zhishu.welcome.title')}</DialogTitle>
          <DialogDescription>{t('zhishu.welcome.description')}</DialogDescription>
        </DialogHeader>
        {shownGift && (
          <div className="flex items-center gap-3 rounded-xl bg-primary/10 p-3">
            <Gift className="size-5 shrink-0 text-primary" />
            <span className="min-w-0 flex-1 font-medium text-foreground text-sm">
              {t(shownGift.status === 'claimed' ? 'zhishu.welcome.gift_claimed' : 'zhishu.welcome.gift', {
                amount: shownGift.amountDisplay
              })}
            </span>
            {shownGift.status === 'available' && (
              <Button
                size="sm"
                loading={claiming}
                onClick={() => {
                  setAskedForGift(true)
                  // The line above turns to "received", which says it all.
                  void claim({ announce: false })
                }}>
                {t('zhishu.gift.claim')}
              </Button>
            )}
          </div>
        )}
        <div className="grid gap-2">
          {STARTS.map(({ route, icon: Icon, title, description }) => (
            <Button
              key={route}
              variant="outline"
              className="h-auto justify-start gap-3 rounded-xl p-3 text-left"
              onClick={() => start(route)}>
              <Icon className="size-5 shrink-0 text-primary" />
              <span className="min-w-0">
                <span className="block font-medium text-sm">{t(title)}</span>
                <span className="block whitespace-normal text-muted-foreground text-xs">{t(description)}</span>
              </span>
            </Button>
          ))}
        </div>
        <p className="text-muted-foreground text-xs">{t('zhishu.welcome.tools_hint')}</p>
        {isWin && <p className="text-muted-foreground text-xs">{t('zhishu.welcome.selection_hint')}</p>}
        <Button variant="ghost" size="sm" className="self-end" onClick={() => start()}>
          {t('zhishu.welcome.skip')}
        </Button>
      </DialogContent>
    </Dialog>
  )
}
