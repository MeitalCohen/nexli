import { Receipt } from 'lucide-react'
import type { Item } from '../lib/types'
import { cn, formatPrice, pluralize, spentByCurrency } from '../lib/utils'

/** A soft tone per currency, so a list priced in shekels and dollars reads at a glance. */
const currencyTones: Record<string, string> = {
  ILS: 'bg-amber-soft text-amber-ink',
  USD: 'bg-sage-soft text-sage',
  EUR: 'bg-ocean-soft text-ocean',
  GBP: 'bg-plum-soft text-plum',
}
const fallbackTone = 'bg-clay-soft text-clay-deep'

/** The running total — the bold line that closes a list. */
export function SpentTotals({ items, fallbackCurrency }: { items: Item[]; fallbackCurrency: string }) {
  const totals = spentByCurrency(items, fallbackCurrency)
  if (totals.length === 0) return null
  const bought = items.filter((item) => item.checked).length

  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-3 rounded-2xl border border-line bg-card px-4 py-4 shadow-card sm:px-5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-sage">
        <Receipt size={17} strokeWidth={2.1} />
      </span>
      <span className="text-[10.5px] font-bold tracking-[0.16em] text-ink-2 uppercase">Bought so far</span>
      <span className="rounded-full bg-paper-2 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-ink-2">
        {pluralize(bought, 'item')}
      </span>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {totals.map((total) => (
          <span
            key={total.currency}
            className={cn(
              'rounded-xl px-3.5 py-2 font-display text-[19px] leading-none font-bold tabular-nums',
              currencyTones[total.currency] ?? fallbackTone,
            )}
          >
            {formatPrice(total.amount, total.currency)}
          </span>
        ))}
      </div>
    </div>
  )
}
