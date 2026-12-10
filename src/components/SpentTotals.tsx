import type { Item } from '../lib/types'
import { formatPrice, spentByCurrency } from '../lib/utils'

/** One total per currency used on the list (e.g. shekels and dollars). */
export function SpentTotals({ items, fallbackCurrency }: { items: Item[]; fallbackCurrency: string }) {
  const totals = spentByCurrency(items, fallbackCurrency)
  if (totals.length === 0) return null

  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-2xl border border-line bg-card px-4 py-3">
      <span className="text-[12.5px] text-muted">Bought so far</span>
      <div className="flex flex-wrap items-center gap-4">
        {totals.map((total, index) => (
          <span key={total.currency} className="flex items-center gap-4">
            {index > 0 ? <span className="h-4 w-px bg-line" aria-hidden /> : null}
            <span className="font-display text-[16px] font-semibold tabular-nums text-ink">
              {formatPrice(total.amount, total.currency)}
            </span>
          </span>
        ))}
      </div>
    </div>
  )
}
