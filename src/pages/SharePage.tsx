import { useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ArrowDownAZ,
  ArrowUpDown,
  ArrowUpRight,
  CalendarPlus,
  CircleAlert,
  Eye,
  GripVertical,
  Loader2,
  Lock,
  Plus,
  Search,
  Share2,
  X,
} from 'lucide-react'
import type { Item, Scope } from '../lib/types'
import { contributorList, findDuplicateItem, orderItems, withPositions } from '../lib/utils'
import { usePageTitle } from '../lib/title'
import { useApp } from '../state/AppContext'
import { useListData } from '../hooks/useListData'
import { useItemSort } from '../hooks/useItemSort'
import { useItemView } from '../hooks/useItemView'
import { ItemsView } from '../components/ItemsView'
import { ViewToggle } from '../components/ViewToggle'
import { ListHeader } from '../components/ListHeader'
import { ItemDialog, type ItemDraft } from '../components/ItemDialog'
import { PurchaseDialog } from '../components/PurchaseDialog'
import { BoughtHeading, ConfirmDialog, Menu } from '../components/ui'
import { DeletedItemsSection } from '../components/DeletedItemsSection'
import { SpentTotals } from '../components/SpentTotals'

export function SharePage({ token }: { token: string }) {
  const { backend, notify } = useApp()
  const scope = useMemo<Scope>(() => ({ kind: 'share', token }), [token])
  const { status, list, items, setItems, markBusy, error } = useListData(scope)
  usePageTitle(list?.title)

  const [newTitle, setNewTitle] = useState('')
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<{ mode: 'new' | 'edit'; item: Item | null } | null>(null)
  const [purging, setPurging] = useState<Item | null>(null)
  const [purchase, setPurchase] = useState<Item | null>(null)
  const [query, setQuery] = useState('')
  const [sortMode, setSortMode] = useItemSort(token)
  const [viewMode, setViewMode] = useItemView(token)
  const inputRef = useRef<HTMLInputElement>(null)

  const canEdit = list?.role === 'editor'
  const activeItems = useMemo(() => orderItems(items.filter((item) => !item.deletedAt)), [items])
  const toBuy = activeItems.filter((item) => !item.checked)
  const bought = activeItems.filter((item) => item.checked)
  const deletedItems = items
    .filter((item) => item.deletedAt)
    .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))
  const checked = bought.length
  const contributors = useMemo(() => contributorList(items), [items])

  const term = query.trim().toLowerCase()
  const matches = (item: Item) => !term || item.title.toLowerCase().includes(term)
  const sortedOpen = useMemo(() => {
    if (sortMode === 'name') {
      return [...toBuy].sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }))
    }
    if (sortMode === 'date') {
      return [...toBuy].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    }
    return toBuy
  }, [sortMode, toBuy])
  const visibleOpen = sortedOpen.filter(matches)
  const visibleBought = bought.filter(matches)
  const sortLabel = sortMode === 'manual' ? 'Manual' : sortMode === 'name' ? 'Name' : 'Date'

  async function addFromInput(event: FormEvent) {
    event.preventDefault()
    const title = newTitle.trim()
    if (!title || adding) return
    const duplicate = findDuplicateItem(items, title)
    if (duplicate) {
      setAddError(`“${duplicate.title}” is already on this list.`)
      return
    }
    setAddError(null)
    setAdding(true)
    markBusy(true)
    try {
      const created = await backend.addItem(scope, { title })
      setItems((current) => [...current, created])
      setNewTitle('')
      inputRef.current?.focus()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not add that item.', 'error')
    } finally {
      setAdding(false)
      markBusy(false)
    }
  }

  function toggle(item: Item) {
    if (!canEdit) return
    const next = !item.checked
    const checkedAt = next ? new Date().toISOString() : null
    const previous = items
    const updated = items.map((entry) =>
      entry.id === item.id ? { ...entry, checked: next, checkedAt } : entry,
    )
    const ordered = withPositions(orderItems(updated.filter((entry) => !entry.deletedAt)))
    setItems([...ordered, ...updated.filter((entry) => entry.deletedAt)])
    if (next) setPurchase(ordered.find((entry) => entry.id === item.id) ?? null)
    markBusy(true)
    Promise.all([
      backend.updateItem(scope, item.id, { checked: next, checkedAt }),
      backend.reorderItems(scope, ordered.map((entry) => entry.id)),
    ])
      .catch(() => {
        setItems(previous)
        notify('That change did not save.', 'error')
      })
      .finally(() => markBusy(false))
  }

  function reorderSection(section: 'buy' | 'bought', ids: string[]) {
    const orderedIds = [
      ...(section === 'buy' ? ids : toBuy.map((item) => item.id)),
      ...(section === 'bought' ? ids : bought.map((item) => item.id)),
    ]
    const byId = new Map(items.map((item) => [item.id, item]))
    const next = orderedIds.map((id, index) => ({ ...(byId.get(id) as Item), position: index }))
    const deleted = items.filter((item) => item.deletedAt)
    setItems([...next, ...deleted])
    markBusy(true)
    backend
      .reorderItems(scope, orderedIds)
      .catch(() => notify('Could not save the new order.', 'error'))
      .finally(() => markBusy(false))
  }

  async function saveDialog(draft: ItemDraft) {
    if (!dialog) return
    const duplicate = findDuplicateItem(items, draft.title, dialog.item?.id)
    if (duplicate) throw new Error(`“${duplicate.title}” is already on this list.`)
    const wasChecked = dialog.item?.checked ?? false
    const checkedAt = draft.checked
      ? wasChecked
        ? (dialog.item?.checkedAt ?? null)
        : new Date().toISOString()
      : null
    const payload = { ...draft, checkedAt }
    markBusy(true)
    try {
      if (dialog.mode === 'new') {
        const created = await backend.addItem(scope, payload)
        setItems((current) => [...current, created])
      } else if (dialog.item) {
        await backend.updateItem(scope, dialog.item.id, payload)
        const updated = items.map((entry) =>
          entry.id === dialog.item?.id ? { ...entry, ...payload } : entry,
        )
        const ordered = withPositions(orderItems(updated.filter((entry) => !entry.deletedAt)))
        setItems([...ordered, ...updated.filter((entry) => entry.deletedAt)])
        void backend.reorderItems(scope, ordered.map((entry) => entry.id))
      }
    } finally {
      markBusy(false)
    }
  }

  async function trashItem(item: Item) {
    const deletedAt = new Date().toISOString()
    setItems((current) => current.map((entry) => (entry.id === item.id ? { ...entry, deletedAt } : entry)))
    markBusy(true)
    try {
      await backend.updateItem(scope, item.id, { deletedAt })
    } catch {
      notify('Could not delete that item.', 'error')
      setItems((current) => current.map((entry) => (entry.id === item.id ? { ...entry, deletedAt: null } : entry)))
    } finally {
      markBusy(false)
    }
  }

  async function restoreItem(item: Item) {
    setItems((current) => current.map((entry) => (entry.id === item.id ? { ...entry, deletedAt: null } : entry)))
    markBusy(true)
    try {
      await backend.updateItem(scope, item.id, { deletedAt: null })
    } catch {
      notify('Could not restore that item.', 'error')
    } finally {
      markBusy(false)
    }
  }

  async function purgeItem(item: Item) {
    setItems((current) => current.filter((entry) => entry.id !== item.id))
    setPurging(null)
    markBusy(true)
    try {
      await backend.deleteItem(scope, item.id)
    } catch {
      notify('Could not delete that item.', 'error')
      setItems((current) => [...current, item])
    } finally {
      markBusy(false)
    }
  }

  if (status === 'loading') {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 pt-8 sm:px-6">
        <div className="h-40 animate-pulse rounded-3xl bg-paper-2" />
        <div className="mt-6 space-y-2">
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-16 animate-pulse rounded-2xl bg-paper-2/70" />
          ))}
        </div>
      </div>
    )
  }

  if (status === 'missing' || status === 'error') {
    return (
      <div className="mx-auto flex min-h-[65vh] w-full max-w-md flex-col items-center justify-center px-6 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-paper-2 text-ink-2">
          <Lock size={22} />
        </span>
        <h1 className="mt-4 text-[26px]">This link is not active</h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
          {status === 'error'
            ? error
            : 'It may have been opened already, turned off by the owner, or copied incompletely.'}
        </p>
        <a href="#/" className="btn btn-secondary btn-md mt-5">
          Go to Nexli
          <ArrowUpRight size={15} />
        </a>
      </div>
    )
  }

  if (!list) return null

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-5 pb-24 sm:px-6 sm:pt-7">
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="chip bg-paper-2 px-2.5 py-1 text-ink-2">
          <Share2 size={11} />
          Shared list
        </span>
        <a href="#/" className="btn btn-ghost btn-sm text-muted">
          Open Nexli
          <ArrowUpRight size={14} />
        </a>
      </div>

      <ListHeader
        list={list}
        total={activeItems.length}
        checked={checked}
        contributors={contributors}
        canEdit={false}
        badge={
          <span className="chip bg-paper-2 text-ink-2">
            <Eye size={11} />
            {canEdit ? 'You can edit this list' : 'View only'}
          </span>
        }
      />

      {canEdit ? (
        <>
          <form onSubmit={addFromInput} className="mt-5">
          <div className="flex items-center gap-2 rounded-2xl border border-line bg-card p-1.5 pl-3.5 shadow-card transition focus-within:border-clay/40 focus-within:ring-4 focus-within:ring-clay/10">
            <Plus size={18} className="shrink-0 text-muted" />
            <input
              ref={inputRef}
              value={newTitle}
              onChange={(event) => {
                setNewTitle(event.target.value)
                if (addError) setAddError(null)
              }}
              className="min-w-0 flex-1 bg-transparent py-2 text-[14.5px] outline-none placeholder:text-muted/80"
              placeholder="Add something to the list…"
              maxLength={160}
              aria-label="New item"
            />
            <button type="submit" className="btn btn-primary btn-sm h-9 shrink-0 px-4" disabled={adding || !newTitle.trim()}>
              {adding ? <Loader2 size={13} className="animate-spin" /> : null}
              Add
            </button>
          </div>
          {addError ? (
            <p className="mt-2 flex items-center gap-1.5 px-1 text-[12px] font-medium text-clay-deep">
              <CircleAlert size={13} />
              {addError}
            </p>
          ) : null}
          </form>
        </>
      ) : (
        <div className="mt-5 flex items-center gap-2 rounded-2xl border border-line bg-paper-2/60 px-4 py-3 text-[12.5px] text-ink-2">
          <Eye size={15} className="shrink-0 text-muted" />
          The owner shared this list as view only.
        </div>
      )}

      <div className="mt-4 flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="field h-9 rounded-full bg-card pr-9 pl-9 text-[13px]"
            placeholder="Search this list…"
            aria-label="Search items"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute top-1/2 right-2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted transition hover:bg-paper-2 hover:text-ink"
              aria-label="Clear search"
            >
              <X size={13} />
            </button>
          ) : null}
        </div>
        <ViewToggle value={viewMode} onChange={setViewMode} />
        <Menu
          trigger={
            <button type="button" className="btn btn-secondary btn-sm h-9 shrink-0 gap-1.5" aria-label="Sort items">
              <ArrowUpDown size={14} />
              <span className="hidden sm:inline">{sortLabel}</span>
            </button>
          }
          actions={[
            {
              label: 'Manual order',
              icon: <GripVertical size={14} />,
              selected: sortMode === 'manual',
              onSelect: () => setSortMode('manual'),
            },
            {
              label: 'Name (A–Z)',
              icon: <ArrowDownAZ size={14} />,
              selected: sortMode === 'name',
              onSelect: () => setSortMode('name'),
            },
            {
              label: 'Date added',
              icon: <CalendarPlus size={14} />,
              selected: sortMode === 'date',
              onSelect: () => setSortMode('date'),
            },
          ]}
        />
      </div>

      <div className="mt-4 mb-2.5 flex items-center justify-between px-1">
        <p className="text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
          {activeItems.length
            ? term
              ? `${visibleOpen.length + visibleBought.length} of ${activeItems.length} items`
              : `${activeItems.length} items`
            : 'Items'}
        </p>
      </div>

      {activeItems.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-line-strong/70 bg-card/40 px-6 py-14 text-center">
          <span className="text-[30px]">{list.emoji}</span>
          <p className="mt-2 text-[15px] font-medium text-ink">Nothing on this list yet</p>
        </div>
      ) : (
        <>
          {visibleOpen.length ? (
            <ItemsView
              view={viewMode}
              items={visibleOpen}
              list={list}
              canEdit={canEdit}
              sortable={sortMode === 'manual' && !term}
              onToggle={toggle}
              onOpen={(item) => setDialog({ mode: 'edit', item })}
              onReorder={(ids) => reorderSection('buy', ids)}
            />
          ) : null}
          {visibleBought.length ? (
            <>
              <BoughtHeading count={visibleBought.length} />
              <ItemsView
                view={viewMode}
                items={visibleBought}
                list={list}
                canEdit={canEdit}
                sortable={false}
                onToggle={toggle}
                onOpen={(item) => setDialog({ mode: 'edit', item })}
                onReorder={(ids) => reorderSection('bought', ids)}
              />
            </>
          ) : null}
          {visibleOpen.length === 0 && visibleBought.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-line-strong/70 bg-card/40 px-6 py-14 text-center">
              <span className="text-[26px]">🔎</span>
              <p className="mt-2 text-[15px] font-medium text-ink">No items match “{query.trim()}”</p>
              <button type="button" className="btn btn-ghost btn-sm mt-2" onClick={() => setQuery('')}>
                Clear search
              </button>
            </div>
          ) : null}
        </>
      )}

      <DeletedItemsSection
        items={deletedItems}
        canEdit={canEdit}
        onRestore={(item) => void restoreItem(item)}
        onPurge={(item) => setPurging(item)}
      />

      <SpentTotals items={activeItems} fallbackCurrency={list.currency} />

      <ItemDialog
        open={Boolean(dialog)}
        mode={dialog?.mode ?? 'new'}
        item={dialog?.item ?? null}
        list={list}
        canEdit={canEdit}
        onClose={() => setDialog(null)}
        onSubmit={saveDialog}
        onDelete={dialog?.item ? () => void trashItem(dialog.item as Item) : undefined}
      />

      <PurchaseDialog
        open={Boolean(purchase)}
        item={purchase}
        list={list}
        onClose={() => setPurchase(null)}
        onSave={(patch) => {
          if (!purchase) return
          setItems((current) =>
            current.map((entry) => (entry.id === purchase.id ? { ...entry, ...patch } : entry)),
          )
          void backend
            .updateItem(scope, purchase.id, patch)
            .catch(() => notify('Could not save those details.', 'error'))
        }}
      />

      <ConfirmDialog
        open={Boolean(purging)}
        title={`Delete “${purging?.title ?? ''}” forever?`}
        description="This removes the item for good. There is no restore after this."
        confirmLabel="Delete forever"
        onClose={() => setPurging(null)}
        onConfirm={() => purging && void purgeItem(purging)}
      />

      <p className="mt-8 text-center text-[11px] text-muted">
        Shared with Nexli · the owner controls who can edit
      </p>
    </div>
  )
}
