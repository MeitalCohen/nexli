import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, ImageOff, ImagePlus, Link2, Loader2, Store, Tag, Trash2, X } from 'lucide-react'
import type { Item, ShoppingList } from '../lib/types'
import { canLoadImage, resolveImageLink } from '../lib/image'
import { currencySymbol, formatDate, parsePriceInput, todayInput } from '../lib/utils'
import { useApp } from '../state/AppContext'
import { Avatar, CurrencyPicker, Modal, Switch } from './ui'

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
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkValue, setLinkValue] = useState('')
  const [linkError, setLinkError] = useState<string | null>(null)
  const [linkLoading, setLinkLoading] = useState(false)
  const [broken, setBroken] = useState(false)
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
    setLinkOpen(false)
    setLinkValue('')
    setLinkError(null)
    setLinkLoading(false)
    setBroken(false)
  }, [open, mode, item])

  useEffect(() => {
    setBroken(false)
  }, [draft.imageUrl])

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

  async function applyLink() {
    const resolved = resolveImageLink(linkValue)
    if (!resolved) {
      setLinkError('Paste a link to an image first.')
      return
    }
    setLinkLoading(true)
    setLinkError(null)
    const ok = await canLoadImage(resolved)
    setLinkLoading(false)
    if (!ok) {
      setLinkError('That link did not load as an image. Try “Copy image address” from the picture itself.')
      return
    }
    update('imageUrl', resolved)
    setBroken(false)
    setLinkOpen(false)
    setLinkValue('')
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
        price: parsePriceInput(priceText),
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
            {draft.imageUrl && !broken ? (
              <img
                src={draft.imageUrl}
                alt=""
                onError={() => setBroken(true)}
                className="h-[88px] w-[88px] rounded-2xl border border-line object-cover"
              />
            ) : draft.imageUrl && broken ? (
              <div className="flex h-[88px] w-[88px] flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-clay/40 bg-clay-soft/40 text-clay-deep">
                <ImageOff size={18} />
                <span className="text-[10px] font-medium">Link broken</span>
              </div>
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
              <button
                type="button"
                className="btn btn-ghost btn-sm px-2 text-[12px] text-muted hover:text-ink"
                onClick={() => setLinkOpen((value) => !value)}
                disabled={!canEdit}
              >
                <Link2 size={13} />
                Paste a link
              </button>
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

        {linkOpen ? (
          <div className="rounded-xl border border-line bg-paper/50 p-2.5">
            <div className="flex items-center gap-1.5">
              <Link2 size={14} className="shrink-0 text-muted" />
              <input
                className="field h-9 flex-1 text-[12.5px]"
                placeholder="https://…/photo.jpg"
                value={linkValue}
                onChange={(event) => {
                  setLinkValue(event.target.value)
                  if (linkError) setLinkError(null)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void applyLink()
                  }
                }}
                disabled={!canEdit || linkLoading}
                aria-label="Image link"
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm h-9 shrink-0"
                onClick={() => void applyLink()}
                disabled={!canEdit || linkLoading || !linkValue.trim()}
              >
                {linkLoading ? <Loader2 size={13} className="animate-spin" /> : null}
                Use
              </button>
            </div>
            <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted">
              Right-click an image → “Copy image address”. Google Images result links are converted automatically;
              some sites block hotlinking.
            </p>
            {linkError ? <p className="mt-1 text-[11px] font-medium text-clay-deep">{linkError}</p> : null}
          </div>
        ) : null}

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
                  <CurrencyPicker
                    value={draft.currency}
                    onChange={(code) => update('currency', code)}
                    currencies={currencies}
                    disabled={!canEdit}
                  />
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
