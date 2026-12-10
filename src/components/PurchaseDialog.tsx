import { useEffect, useState } from 'react'
import { CalendarDays, Store, Tag } from 'lucide-react'
import type { Item, ItemPatch, ShoppingList } from '../lib/types'
import { currencySymbol, parsePriceInput, todayInput } from '../lib/utils'
import { CurrencyPicker, Modal } from './ui'

/**
 * Pops up the moment something is ticked off. It is deliberately skippable:
 * closing it keeps the item bought and leaves the "Where & when?" link on it.
 */
export function PurchaseDialog({
  open,
  item,
  list,
  onClose,
  onSave,
}: {
  open: boolean
  item: Item | null
  list: ShoppingList
  onClose: () => void
  onSave: (patch: ItemPatch) => void
}) {
  const [store, setStore] = useState('')
  const [date, setDate] = useState(() => todayInput())
  const [priceText, setPriceText] = useState('')
  const [currency, setCurrency] = useState(list.currency)

  useEffect(() => {
    if (!open || !item) return
    setStore(item.store ?? '')
    setDate(item.purchasedAt ?? todayInput())
    setPriceText(item.price === null ? '' : String(item.price))
    setCurrency(item.currency || list.currency)
  }, [open, item, list.currency])

  const currencies = [...new Set([list.currency, 'ILS', 'USD'])]

  function save() {
    onSave({
      store: store.trim() || null,
      purchasedAt: date || null,
      price: parsePriceInput(priceText),
      currency,
    })
    onClose()
  }

  return (
    <Modal
      open={open && Boolean(item)}
      onClose={onClose}
      title={`Bought “${item?.title ?? ''}”`}
      subtitle="Where did it come from? Skip this and you can add it later."
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Skip for now
          </button>
          <button type="button" className="btn btn-primary btn-sm px-4" onClick={save}>
            Save details
          </button>
        </>
      }
    >
      <div className="space-y-3.5 pb-1">
        <div>
          <label className="label" htmlFor="purchase-store">
            <Store size={11} className="mr-1 inline" />
            Store
          </label>
          <input
            id="purchase-store"
            className="field"
            value={store}
            onChange={(event) => setStore(event.target.value)}
            placeholder="Where did you buy it?"
            maxLength={120}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="purchase-date">
              <CalendarDays size={11} className="mr-1 inline" />
              Date
            </label>
            <input
              id="purchase-date"
              type="date"
              className="field"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="label mb-0" htmlFor="purchase-price">
                <Tag size={11} className="mr-1 inline" />
                Price
              </label>
              <CurrencyPicker value={currency} onChange={setCurrency} currencies={currencies} />
            </div>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[13px] text-muted">
                {currencySymbol(currency)}
              </span>
              <input
                id="purchase-price"
                className="field bg-card pl-8 tabular-nums"
                value={priceText}
                onChange={(event) => setPriceText(event.target.value)}
                inputMode="decimal"
                placeholder="0.00"
              />
            </div>
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-muted">
          Close this without filling anything and the “Where &amp; when?” link stays on the item.
        </p>
      </div>
    </Modal>
  )
}
