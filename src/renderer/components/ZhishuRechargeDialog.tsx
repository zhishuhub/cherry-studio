import type { TFunction } from 'i18next'
import { CircleCheck, LoaderCircle, QrCode } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR, { useSWRConfig } from 'swr'

import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@cherrystudio/ui'
import { loggerService } from '@logger'
import { useZhishuBalance } from '@renderer/hooks/useZhishuBalance'
import { ipcApi } from '@renderer/ipc'
import { EVENT_NAMES, EventEmitter } from '@renderer/services/EventService'
import { toast } from '@renderer/services/toast'
import { openExternalWebsite } from '@renderer/services/website'
import { cn } from '@renderer/utils/style'
import {
  formatZhishuCredit,
  formatZhishuYuan,
  isZhishuPaymentClosed,
  ZHISHU_RECHARGE_TIER_KEYS,
  zhishuPayMethods,
  zhishuPaymentDeadline,
  zhishuPaymentMinutesLeft,
  zhishuPaymentPollDelay,
  zhishuRechargePackages
} from '@shared/data/presets/zhishuTopUp'
import { IpcError } from '@shared/ipc/errors/IpcError'
import { zhishuErrorCodes } from '@shared/ipc/errors/zhishu'
import type { ZhishuPayMethod, ZhishuTopUpOrder } from '@shared/ipc/schemas/zhishu'

const logger = loggerService.withContext('ZhishuRechargeDialog')

type PaymentPhase = 'idle' | 'creating' | 'pending' | 'success' | 'expired'

const METHOD_LABEL_KEYS: Record<ZhishuPayMethod, string> = {
  wechat: 'zhishu.recharge.wechat',
  alipay: 'zhishu.recharge.alipay'
}

const SCAN_LABEL_KEYS: Record<ZhishuPayMethod, string> = {
  wechat: 'zhishu.recharge.scan_wechat',
  alipay: 'zhishu.recharge.scan_alipay'
}

/**
 * What to tell the user when a top-up call fails: worded here by error code; only the site's own refusal text
 * (REJECTED with a message) is shown as is.
 */
function rechargeErrorText(error: unknown, t: TFunction): string {
  if (error instanceof IpcError) {
    switch (error.code) {
      case zhishuErrorCodes.NETWORK:
        return t('zhishu.error.network')
      case zhishuErrorCodes.UNSUPPORTED:
        return t('zhishu.recharge.unsupported')
      case zhishuErrorCodes.TOO_MANY_ATTEMPTS:
        return t('zhishu.recharge.too_many')
      case zhishuErrorCodes.SIGNED_OUT:
        return t('zhishu.login.expired')
      case zhishuErrorCodes.REJECTED:
        if (error.message) return error.message
        break
    }
  }
  return t('zhishu.recharge.failed')
}

type ZhishuRechargeDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * Zhishu build: top up without leaving the app. Pick one of the site's packages and WeChat Pay or Alipay, place
 * the order, scan the QR code with the phone; the dialog asks the site until the money arrives and refreshes the
 * balance. Mirrors the website's wallet dialog (same packages, schedule and expiry), with the less common options
 * (any amount, redeem codes, invoices, team purchase) left to the website.
 */
export function ZhishuRechargeDialog({ open, onOpenChange }: ZhishuRechargeDialogProps) {
  const { t } = useTranslation()
  const { mutate } = useSWRConfig()
  const { status, loggedIn, balance } = useZhishuBalance()
  const site = status?.site ?? ''
  const teamMember = balance.data?.teamMember === true
  // Not re-read when the window regains focus: a failed refresh must not swap out a code the user is scanning.
  const info = useSWR(
    open && loggedIn && !teamMember ? 'zhishu/topup-info' : null,
    () => ipcApi.request('zhishu.get_topup_info'),
    { revalidateOnFocus: false, revalidateOnReconnect: false }
  )

  const [method, setMethod] = useState<ZhishuPayMethod | null>(null)
  const [packageId, setPackageId] = useState<string | null>(null)
  const [phase, setPhase] = useState<PaymentPhase>('idle')
  const [order, setOrder] = useState<ZhishuTopUpOrder | null>(null)
  const [deadline, setDeadline] = useState(0)
  const [credited, setCredited] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  // Every new order or change of choice bumps this; replies for an older one are dropped.
  const orderRequestRef = useRef(0)

  const methods = info.data ? zhishuPayMethods(info.data) : []
  const activeMethod = method && methods.includes(method) ? method : (methods[0] ?? null)
  const packages = info.data && activeMethod ? zhishuRechargePackages(info.data, activeMethod) : []
  const selected = packages.find((entry) => entry.id === packageId) ?? packages[0] ?? null

  const resetPayment = useCallback(() => {
    orderRequestRef.current += 1
    setPhase('idle')
    setOrder(null)
    setDeadline(0)
    setCredited(null)
    setError('')
  }, [])

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      resetPayment()
      setMethod(null)
      setPackageId(null)
    }
    onOpenChange(next)
  }

  const createOrder = async () => {
    if (!selected || !activeMethod) return
    orderRequestRef.current += 1
    const requestId = orderRequestRef.current
    setPhase('creating')
    setOrder(null)
    setCredited(null)
    setError('')
    try {
      const next = await ipcApi.request('zhishu.create_topup_order', { method: activeMethod, packageId: selected.id })
      if (requestId !== orderRequestRef.current) return
      const receivedAt = Date.now()
      setOrder(next)
      setDeadline(zhishuPaymentDeadline(next, receivedAt))
      setNow(receivedAt)
      setPhase('pending')
    } catch (createError) {
      if (requestId !== orderRequestRef.current) return
      logger.warn('Placing a Zhishu top-up order failed', createError as Error)
      setError(rechargeErrorText(createError, t))
      setPhase('idle')
    }
  }

  // While the code waits to be scanned: ask the site on the website's schedule, pause while the window is hidden.
  useEffect(() => {
    if (phase !== 'pending' || !order || !activeMethod) return
    const requestId = orderRequestRef.current
    const payMethod = activeMethod
    const startedAt = Date.now()
    let cancelled = false
    let checking = false
    let timer = 0
    const schedule = () => {
      if (cancelled || document.hidden) return
      timer = window.setTimeout(() => void check(), zhishuPaymentPollDelay(Date.now() - startedAt))
    }
    const check = async () => {
      timer = 0
      if (checking || cancelled) return
      if (deadline > 0 && Date.now() >= deadline) {
        setPhase('expired')
        return
      }
      checking = true
      try {
        const result = await ipcApi.request('zhishu.get_topup_order', { method: payMethod, tradeNo: order.tradeNo })
        if (cancelled || requestId !== orderRequestRef.current) return
        if (result.status === 'success') {
          const amount = result.creditAmount || order.creditAmount
          setCredited(amount)
          setPhase('success')
          toast.success(t('zhishu.recharge.success', { credit: formatZhishuCredit(amount) }))
          void mutate('zhishu/balance')
          void mutate('zhishu/spend')
          return
        }
        if (isZhishuPaymentClosed(result.status)) {
          setPhase('expired')
          return
        }
      } catch (checkError) {
        // A network blip: ask again next time.
        logger.debug('Checking a Zhishu top-up order failed', checkError as Error)
      } finally {
        checking = false
      }
      schedule()
    }
    const handleVisibilityChange = () => {
      if (document.hidden) {
        window.clearTimeout(timer)
        timer = 0
      } else if (!timer && !checking) {
        void check()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    void check()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [activeMethod, deadline, mutate, order, phase, t])

  // The "expires in N minutes" line only needs the clock while a code is showing.
  useEffect(() => {
    if (phase !== 'pending' || deadline <= 0) return
    const timer = window.setInterval(() => setNow(Date.now()), 10_000)
    return () => window.clearInterval(timer)
  }, [deadline, phase])

  const openWallet = () => {
    if (site) void openExternalWebsite(`${site}/wallet`)
  }
  const minutesLeft = phase === 'pending' ? zhishuPaymentMinutesLeft(deadline, now) : null
  const scanLabel =
    order && activeMethod
      ? t(SCAN_LABEL_KEYS[activeMethod], { amount: formatZhishuYuan(order.payAmount || (selected?.payAmount ?? 0)) })
      : ''
  const balanceText = balance.data?.display || t('zhishu.account.balance_unavailable')
  // An error only replaces the dialog before the packages ever loaded; later failed refreshes keep what is shown.
  const infoError = info.error && !info.data ? rechargeErrorText(info.error, t) : ''

  let body: ReactNode
  if (teamMember) {
    body = <p className="py-2 text-muted-foreground text-sm">{t('zhishu.account.team_shared')}</p>
  } else if (!info.data && !info.error) {
    body = (
      <div className="flex min-h-40 items-center justify-center text-muted-foreground text-sm">
        <LoaderCircle className="mr-2 size-4 animate-spin" aria-hidden />
        {t('common.loading')}
      </div>
    )
  } else if (infoError || methods.length === 0 || !selected) {
    body = (
      <div className="flex flex-col items-start gap-3 py-2">
        <p className="text-muted-foreground text-sm">{infoError || t('zhishu.recharge.unavailable')}</p>
        <Button size="sm" onClick={openWallet}>
          {t('zhishu.recharge.go_website_recharge')}
        </Button>
      </div>
    )
  } else {
    body = (
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_206px]">
        <div className="min-w-0 space-y-3">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('zhishu.recharge.packages')}>
            {packages.map((entry) => {
              const active = entry.id === selected.id
              const tierKey = ZHISHU_RECHARGE_TIER_KEYS[entry.id]
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    if (active) return
                    setPackageId(entry.id)
                    resetPayment()
                  }}
                  className={cn(
                    'rounded-lg border px-2.5 py-2 text-left text-xs transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary',
                    active ? 'border-primary ring-1 ring-primary' : 'border-border'
                  )}>
                  {tierKey && <span className="block text-muted-foreground">{t(tierKey)}</span>}
                  <span className="block font-semibold text-foreground text-sm">¥{formatZhishuYuan(entry.payAmount)}</span>
                  <span className="block text-muted-foreground">
                    {t('zhishu.recharge.credit', { credit: formatZhishuCredit(entry.creditAmount) })}
                  </span>
                  {entry.imageCredits > 0 && (
                    <span className="block text-primary">
                      {t('zhishu.recharge.bonus_credits', { number: entry.imageCredits })}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          {methods.length > 1 && (
            <div className="flex gap-2" role="radiogroup" aria-label={t('zhishu.recharge.method')}>
              {methods.map((entry) => (
                <Button
                  key={entry}
                  type="button"
                  size="sm"
                  variant="outline"
                  role="radio"
                  aria-checked={entry === activeMethod}
                  className={cn('flex-1', entry === activeMethod && 'border-primary ring-1 ring-primary')}
                  onClick={() => {
                    if (entry === activeMethod) return
                    setMethod(entry)
                    resetPayment()
                  }}>
                  {t(METHOD_LABEL_KEYS[entry])}
                </Button>
              ))}
            </div>
          )}
          <p className="text-muted-foreground text-xs">
            {t('zhishu.recharge.more')}{' '}
            <button type="button" className="text-link hover:underline" onClick={openWallet}>
              {t('zhishu.recharge.go_website')}
            </button>
          </p>
        </div>
        <div className="flex flex-col items-center text-center">
          <div className="flex size-[206px] items-center justify-center rounded-lg border border-border bg-white">
            {phase === 'pending' && order && activeMethod === 'alipay' ? (
              // Alipay's cashier page draws its own code (the site asks for a 180px one), as on the website.
              <iframe
                src={order.qrCode}
                title={scanLabel}
                className="size-[180px] border-0 bg-white"
                scrolling="no"
              />
            ) : phase === 'pending' && order ? (
              <QRCodeSVG value={order.qrCode} size={180} level="M" marginSize={1} title={scanLabel} />
            ) : phase === 'creating' ? (
              <LoaderCircle className="size-6 animate-spin text-neutral-500" aria-hidden />
            ) : phase === 'success' ? (
              <CircleCheck className="size-10 text-green-600" aria-hidden />
            ) : (
              <QrCode className={cn('size-12 text-neutral-400', phase === 'expired' && 'opacity-40')} aria-hidden />
            )}
          </div>
          <div role="status" className="mt-2 min-h-12 space-y-0.5 text-xs">
            {phase === 'pending' && order && activeMethod && (
              <>
                <p className="font-medium text-foreground text-sm">{scanLabel}</p>
                <p className="text-muted-foreground">
                  {t('zhishu.recharge.arrive', {
                    credit: formatZhishuCredit(order.creditAmount || selected.creditAmount)
                  })}
                </p>
                {minutesLeft !== null && (
                  <p className="text-warning">{t('zhishu.recharge.expires_in', { minutes: minutesLeft })}</p>
                )}
                {activeMethod === 'alipay' && (order.payUrl || order.qrCode) && (
                  <button
                    type="button"
                    className="text-link hover:underline"
                    onClick={() => void openExternalWebsite(order.payUrl || order.qrCode)}>
                    {t('zhishu.recharge.alipay_browser')}
                  </button>
                )}
              </>
            )}
            {phase === 'success' && credited !== null && (
              <p className="font-medium text-foreground text-sm">
                {t('zhishu.recharge.success', { credit: formatZhishuCredit(credited) })}
              </p>
            )}
            {error && phase === 'idle' && <p className="text-destructive">{error}</p>}
          </div>
          {phase === 'idle' && (
            <Button size="sm" className="mt-1 w-full" onClick={() => void createOrder()}>
              {t('zhishu.recharge.generate')}
            </Button>
          )}
          {phase === 'expired' && (
            <Button size="sm" variant="outline" className="mt-1 w-full" onClick={() => void createOrder()}>
              {t('zhishu.recharge.expired')}
            </Button>
          )}
          {phase === 'success' && (
            <Button size="sm" className="mt-1 w-full" onClick={() => handleOpenChange(false)}>
              {t('zhishu.recharge.done')}
            </Button>
          )}
          <p className="mt-2 text-[11px] text-muted-foreground">
            {t('zhishu.recharge.agreement_prefix')}
            <button
              type="button"
              className="text-link hover:underline"
              onClick={() => site && void openExternalWebsite(`${site}/recharge-agreement`)}>
              {t('zhishu.recharge.agreement')}
            </button>
          </p>
        </div>
      </div>
    )
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent size="lg" closeLabel={t('common.close')}>
        <DialogHeader>
          <DialogTitle>{t('zhishu.recharge.title')}</DialogTitle>
          <DialogDescription>
            {t('zhishu.recharge.target', { user: status?.userName || '', balance: balanceText })}
          </DialogDescription>
        </DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  )
}

/** Holds the one top-up dialog of the window; `openZhishuRecharge()` opens it from anywhere. */
export function ZhishuRechargeHost() {
  const [open, setOpen] = useState(false)
  useEffect(() => EventEmitter.on(EVENT_NAMES.ZHISHU_OPEN_RECHARGE, () => setOpen(true)), [])
  return <ZhishuRechargeDialog open={open} onOpenChange={setOpen} />
}

export default ZhishuRechargeHost
