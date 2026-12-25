import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import type { ZhishuExample } from './zhishuExamples'

type ZhishuExampleCardsProps = {
  cards: readonly ZhishuExample[]
  onPick: (card: ZhishuExample) => void
  /** Greys the cards while a pick is still being handled, so a second click does not start it twice. */
  disabled?: boolean
  /** One quiet line below the cards. */
  footer?: ReactNode
}

/**
 * Zhishu build: examples of what to ask for, as cards on an otherwise empty page. A pick only fills in the text; the
 * user sends it, so nothing here spends money by itself.
 */
export function ZhishuExampleCards({ cards, onPick, disabled = false, footer }: ZhishuExampleCardsProps) {
  const { t } = useTranslation()

  return (
    // The greeting around the cards lets clicks through to the message list; the cards take them back.
    <div className="@container pointer-events-auto w-full max-w-[600px]">
      {/* Next to an open side pane only the titles fit; whatever is cut off shows on hover. */}
      <div className="grid grid-cols-2 gap-2">
        {cards.map((card) => (
          <button
            key={card.id}
            type="button"
            disabled={disabled}
            title={`${t(card.title)}\n${t(card.description)}`}
            onClick={() => onPick(card)}
            className="flex min-w-0 items-center gap-2.5 rounded-xl border border-border-subtle px-3 py-2 text-left transition-colors hover:bg-accent/40 focus-visible:border-ring disabled:cursor-default disabled:opacity-50">
            <span className="hidden size-8 shrink-0 items-center justify-center rounded-lg bg-muted @md:flex">
              <card.icon className="size-4 text-muted-foreground" aria-hidden />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-foreground text-sm">{t(card.title)}</span>
              <span className="hidden truncate text-muted-foreground text-xs @md:block">{t(card.description)}</span>
            </span>
          </button>
        ))}
      </div>
      {footer && <div className="mt-3 text-center text-muted-foreground text-xs">{footer}</div>}
    </div>
  )
}

export default ZhishuExampleCards
