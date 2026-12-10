import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, ImagePlus, Loader2, Store, Tag, Trash2, X } from 'lucide-react'
import type { Item, ShoppingList } from '../lib/types'
import { cn, currencySymbol, formatDate, todayInput } from '../lib/utils'
import { useApp } from '../state/AppContext'
import { Avatar, Modal, Switch } from './ui'

export interface ItemDraft {
  title: string
  note: string
  imageUrl: string | null
  checked: boolean
  store: string | null
  purchasedAt: string | null
  price: number | null
  currency: string
}

const EMPTY: ItemDraft = {
  title: '',
  note: '',
  imageUrl: null,
  checked: false,
  store: null,
  purchasedAt: null,
  price: null,
  currency: 'USD',
}

function parsePrice(input: string): number | null {
  const cleaned = input.replace(',', '.').replace(/[^\d.]/g, '')
  if (!cleaned) return null
  const value = Number.parseFloat(cleaned)
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : null
}

export function ItemDialog({
  open,
  mode,
  item,
  list,
  canEdit,
  onClose,
  onSubmit,
  onDelete,
}: {
  open: boolean
  mode: 'new' | 'edit'
  item?: Item | null
  list: ShoppingList
  canEdit: boolean
  onClose: () => void
  onSubmit: (draft: ItemDraft) => Promise<void>
  onDelete?: () => void
}) {
  const { backend, notify } = useApp()
  const [draft, setDraft] = useState<ItemDraft>(EMPTY)
  const [priceText, setPriceText] = useState('')
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    if (mode === 'edit' && item) {
      setDraft({
        title: item.title,
        note: item.note,
        imageUrl: item.imageUrl,
        checked: item.checked,
        store: item.store,
        purchasedAt: item.purchasedAt,
        price: item.price,
        currency: item.currency || list.currency,
      })
      setPriceText(item.price === null ? '' : String(item.price))
    } else {
      setDraft({ ...EMPTY, currency: list.currency })
      setPriceText('')
    }
    setError(null)
    setBusy(false)
  }, [open, mode, item])

  const update = <K extends keyof ItemDraft>(key: K, value: ItemDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }))

  async function handleFile(file: File | undefined) {
    if (!file) return
    setUploading(true)
    setError(null)
    try {
      const url = await backend.uploadImage(file)
      update('imageUrl', url)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add that photo.')
    } finally {
      setUploading(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  async function submit() {
    const title = draft.title.trim()
    if (!title) {
      setError('Give it a name first.')
      return
    }
    if (uploading) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit({
        ...draft,
        title,
        note: draft.note.trim(),
        store: draft.store?.trim() || null,
        purchasedAt: draft.purchasedAt || null,
        price: parsePrice(priceText),
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that item.')
      notify('That did not save. Try again?', 'error')
    } finally {
      setBusy(false)
    }
  }

  const currencies = useMemo(() => [...new Set([list.currency, 'ILS', 'USD'])], [list.currency])
  const symbol = currencySymbol(draft.currency)

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'new' ? 'Add an item' : 'Item details'}
      subtitle={list.title}
      footer={
        <>
          <div>
            {mode === 'edit' && onDelete && canEdit ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm text-clay-deep hover:bg-clay-soft"
                onClick={() => {
                  onDelete()
                  onClose()
                }}
                title="Moves to Recently deleted for 30 days"
              >
                <Trash2 size={14} />
                Delete
              </button>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm px-4"
              onClick={() => void submit()}
              disabled={busy || uploading || !canEdit}
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : null}
              {mode === 'new' ? 'Add item' : 'Save changes'}
            </button>
          </div>
        </>
      }
    >
      <div
        className="space-y-4 pt-1 pb-1"
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
            event.preventDefault()
            void submit()
          }
        }}
      >
        <div className="flex items-start gap-4">
          <div className="relative">
            {draft.imageUrl ? (
              <img
                src={draft.imageUrl}
                alt=""
                className="h-[88px] w-[88px] rounded-2xl border border-line object-cover"
              />
            ) : (
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={!canEdit}
                className="flex h-[88px] w-[88px] flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-line-strong bg-paper-2/60 text-muted transition hover:border-clay/50 hover:text-clay disabled:opacity-50"
              >
                {uploading ? <Loader2 size={18} className="animate-spin" /> : <ImagePlus size={18} />}
                <span className="text-[10.5px] font-medium">{uploading ? 'Uploading' : 'Add photo'}</span>
              </button>
            )}
            {uploading && draft.imageUrl ? (
              <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-card/70">
                <Loader2 size={18} className="animate-spin text-clay" />
              </span>
            ) : null}
          </div>

          <div className="min-w-0 flex-1">
            <label className="label" htmlFor="item-title">
              Name
            </label>
            <input
              id="item-title"
              className="field"
              value={draft.title}
              onChange={(event) => update('title', event.target.value)}
              placeholder="Catan, oat milk, birthday card…"
              maxLength={160}
              disabled={!canEdit}
            />
            <div className="mt-2 flex items-center gap-1.5">
              <button
                type="button"
                className="btn btn-ghost btn-sm px-2 text-[12px] text-muted hover:text-ink"
                onClick={() => fileInput.current?.click()}
                disabled={uploading || !canEdit}
              >
                <ImagePlus size={13} />
                {draft.imageUrl ? 'Replace photo' : 'Upload photo'}
              </button>
              {draft.imageUrl ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm px-2 text-[12px] text-muted hover:text-clay-deep"
                  onClick={() => update('imageUrl', null)}
                  disabled={!canEdit}
                >
                  <X size={13} />
                  Remove
                </button>
              ) : null}
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => void handleFile(event.target.files?.[0])}
            />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="item-note">
            Note
          </label>
          <textarea
            id="item-note"
            className="field min-h-[74px] resize-none"
            value={draft.note}
            onChange={(event) => update('note', event.target.value)}
            placeholder="Which edition, size, flavour, who it's for…"
            maxLength={600}
            disabled={!canEdit}
          />
        </div>

        <div className="rounded-2xl border border-line bg-paper/50 p-3.5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[13.5px] font-medium text-ink">Already bought</p>
              <p className="mt-0.5 text-[12px] text-muted">
                {draft.checked ? 'Nice — where did it come from?' : 'Tick this once it is in your hands.'}
              </p>
            </div>
            <Switch
              checked={draft.checked}
              onChange={(next) => {
                update('checked', next)
                if (next && !draft.purchasedAt) update('purchasedAt', todayInput())
              }}
              label="Already bought"
            />
          </div>

          {draft.checked ? (
            <div className="animate-rise mt-3.5 grid gap-3 border-t border-line-soft pt-3.5 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="item-store">
                  <Store size={11} className="mr-1 inline" />
                  Store
                </label>
                <input
                  id="item-store"
                  className="field bg-card"
                  value={draft.store ?? ''}
                  onChange={(event) => update('store', event.target.value || null)}
                  placeholder="Where"
                  disabled={!canEdit}
                />
              </div>
              <div>
                <label className="label" htmlFor="item-date">
                  <CalendarDays size={11} className="mr-1 inline" />
                  Date
                </label>
                <input
                  id="item-date"
                  type="date"
                  className="field bg-card"
                  value={draft.purchasedAt ?? ''}
                  onChange={(event) => update('purchasedAt', event.target.value || null)}
                  disabled={!canEdit}
                />
                {draft.purchasedAt ? (
                  <p className="mt-1 text-[11px] text-muted">{formatDate(draft.purchasedAt)}</p>
                ) : null}
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="label mb-0" htmlFor="item-price">
                    <Tag size={11} className="mr-1 inline" />
                    Price
                  </label>
                  <div
                    className="flex items-center gap-0.5 rounded-md border border-line bg-paper-2/70 p-0.5"
                    role="group"
                    aria-label="Price currency"
                  >
                    {currencies.map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => update('currency', code)}
                        aria-pressed={draft.currency === code}
                        aria-label={code === 'ILS' ? 'Shekels' : code === 'USD' ? 'US dollars' : code}
                        title={code}
                        disabled={!canEdit}
                        className={cn(
                          'rounded px-1.5 py-0.5 text-[11px] leading-none font-semibold transition',
                          draft.currency === code
                            ? 'bg-card text-ink shadow-sm'
                            : 'text-muted hover:text-ink',
                        )}
                      >
                        {currencySymbol(code)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[13px] text-muted">
                    {symbol}
                  </span>
                  <input
                    id="item-price"
                    className="field bg-card pl-8 tabular-nums"
                    value={priceText}
                    onChange={(event) => setPriceText(event.target.value)}
                    inputMode="decimal"
                    placeholder="0.00"
                    disabled={!canEdit}
                  />
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {error ? (
          <p className="rounded-xl bg-clay-soft/70 px-3 py-2 text-[12.5px] font-medium text-clay-deep">{error}</p>
        ) : null}
        {mode === 'edit' && item ? (
          <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-muted">
            <Avatar name={item.createdByName} size={18} />
            <span>
              Added by{' '}
              <span className="font-medium text-ink-2">{item.createdByName?.trim() || 'Guest'}</span>
              {item.createdAt ? <> · {formatDate(item.createdAt)}</> : null}
            </span>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-muted">
            {mode === 'edit' ? 'Items you delete stay in Recently deleted for 30 days.' : 'Photos are resized to keep lists light.'}
          </p>
          <p className="hidden text-[11px] text-muted sm:block">Tip: press ⌘↵ to save.</p>
        </div>
      </div>
    </Modal>
  )
}
