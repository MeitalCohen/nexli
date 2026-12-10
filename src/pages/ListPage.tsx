import { useMemo, useRef, useState, type FormEvent } from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Eye,
  ImagePlus,
  Loader2,
  MoreHorizontal,
  Plus,
  Settings2,
  Share2,
  Trash2,
} from 'lucide-react'
import type { Item, Scope } from '../lib/types'
import { cn, contributorList, orderItems, pluralize, withPositions } from '../lib/utils'
import { usePageTitle } from '../lib/title'
import { useApp } from '../state/AppContext'
import { useListData } from '../hooks/useListData'
import { ItemsList } from '../components/ItemsList'
import { ListHeader } from '../components/ListHeader'
import { DeletedItemsSection } from '../components/DeletedItemsSection'
import { SpentTotals } from '../components/SpentTotals'
import { ListFormDialog } from '../components/ListFormDialog'
import { ShareDialog } from '../components/ShareDialog'
import { ItemDialog, type ItemDraft } from '../components/ItemDialog'
import { PurchaseDialog } from '../components/PurchaseDialog'
import { ConfirmDialog, Menu, Modal } from '../components/ui'

export function ListPage({ listId }: { listId: string }) {
  const { backend, notify } = useApp()
  const scope = useMemo<Scope>(() => ({ kind: 'own', listId }), [listId])
  const { status, list, items, setItems, setList, markBusy, error } = useListData(scope)
  usePageTitle(list?.title)

  const [formOpen, setFormOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [purging, setPurging] = useState<Item | null>(null)
  const [archivePrompt, setArchivePrompt] = useState(false)
  const [purchase, setPurchase] = useState<Item | null>(null)
  const [pendingArchive, setPendingArchive] = useState(false)
  const [dialog, setDialog] = useState<{ mode: 'new' | 'edit'; item: Item | null } | null>(null)
  const [newTitle, setNewTitle] = useState('')
  const [adding, setAdding] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const activeItems = useMemo(() => orderItems(items.filter((item) => !item.deletedAt)), [items])
  const toBuy = activeItems.filter((item) => !item.checked)
  const bought = activeItems.filter((item) => item.checked)
  const deletedItems = items
    .filter((item) => item.deletedAt)
    .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))
  const checked = bought.length
  const contributors = useMemo(() => contributorList(items), [items])
  const canEdit = list?.role !== 'viewer'
  const isOwner = list?.role === 'owner'

  async function addFromInput(event: FormEvent) {
    event.preventDefault()
    const title = newTitle.trim()
    if (!title || adding) return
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
    const wasAllBought = activeItems.length > 0 && activeItems.every((entry) => entry.checked)

    const updated = items.map((entry) =>
      entry.id === item.id ? { ...entry, checked: next, checkedAt } : entry,
    )
    const ordered = withPositions(orderItems(updated.filter((entry) => !entry.deletedAt)))
    setItems([...ordered, ...updated.filter((entry) => entry.deletedAt)])

    if (next) setPurchase(ordered.find((entry) => entry.id === item.id) ?? null)

    const nowAllBought = ordered.length > 0 && ordered.every((entry) => entry.checked)
    if (isOwner && list && !list.archivedAt && !wasAllBought && nowAllBought) {
      if (next) setPendingArchive(true)
      else setArchivePrompt(true)
    }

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
    if (!dialog || !list) return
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
      notify(`“${item.title}” moved to Recently deleted.`)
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
      notify(`“${item.title}” is back on the list.`)
    } catch {
      notify('Could not restore that item.', 'error')
      setItems((current) =>
        current.map((entry) => (entry.id === item.id ? { ...entry, deletedAt: item.deletedAt } : entry)),
      )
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
      notify('Deleted for good.')
    } catch {
      notify('Could not delete that item.', 'error')
      setItems((current) => [...current, item])
    } finally {
      markBusy(false)
    }
  }

  async function clearBought() {
    const bought = activeItems.filter((item) => item.checked)
    const deletedAt = new Date().toISOString()
    setItems((current) =>
      current.map((entry) => (entry.checked && !entry.deletedAt ? { ...entry, deletedAt } : entry)),
    )
    setConfirmClear(false)
    markBusy(true)
    try {
      await Promise.all(bought.map((item) => backend.updateItem(scope, item.id, { deletedAt })))
      notify(`Moved ${pluralize(bought.length, 'bought item')} to Recently deleted.`)
    } catch {
      notify('Could not move everything — reload to check.', 'error')
    } finally {
      markBusy(false)
    }
  }

  async function deleteList() {
    if (!list) return
    try {
      await backend.deleteList(list.id)
      window.location.hash = '#/'
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete that list.', 'error')
    }
  }

  async function setArchived(archive: boolean) {
    if (!list) return
    const archivedAt = archive ? new Date().toISOString() : null
    try {
      await backend.updateList(scope, { archivedAt })
      setList({ ...list, archivedAt })
      setArchivePrompt(false)
      if (archive) {
        notify('List moved to the archive.')
        window.location.hash = '#/'
      } else {
        notify('List restored to your lists.')
      }
    } catch {
      notify('Could not update the archive.', 'error')
    }
  }

  if (status === 'loading') {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 pt-8 sm:px-6">
        <div className="h-4 w-24 animate-pulse rounded-full bg-paper-2" />
        <div className="mt-5 h-40 animate-pulse rounded-3xl bg-paper-2" />
        <div className="mt-6 space-y-2">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="h-16 animate-pulse rounded-2xl bg-paper-2/70" />
          ))}
        </div>
      </div>
    )
  }

  if (status === 'missing' || status === 'error') {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-md flex-col items-center justify-center px-6 text-center">
        <span className="text-[42px]">🫥</span>
        <h1 className="mt-4 text-[26px]">This list is not here</h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
          {status === 'error' ? error : 'It may have been deleted, or you may not have access to it.'}
        </p>
        <a href="#/" className="btn btn-secondary btn-md mt-5">
          <ArrowLeft size={15} />
          Back to your lists
        </a>
      </div>
    )
  }

  if (!list) return null

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-5 pb-24 sm:px-6 sm:pt-7">
      <a href="#/" className="btn btn-ghost btn-sm -ml-2.5 mb-3 text-muted">
        <ArrowLeft size={15} />
        All lists
      </a>

      {list.archivedAt ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-paper-2/60 px-4 py-3">
          <span className="flex items-center gap-2 text-[12.5px] text-ink-2">
            <Archive size={14} className="text-muted" />
            This list is archived — out of the way, but safe.
          </span>
          {isOwner ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void setArchived(false)}>
              <ArchiveRestore size={13} />
              Restore
            </button>
          ) : null}
        </div>
      ) : null}

      <ListHeader
        list={list}
        total={activeItems.length}
        checked={checked}
        contributors={contributors}
        canEdit={isOwner}
        onSettings={() => setFormOpen(true)}
        badge={
          !isOwner ? (
            <span className="chip bg-paper-2 text-ink-2">
              <Eye size={11} />
              Shared with you · {list.role === 'editor' ? 'can edit' : 'view only'}
            </span>
          ) : undefined
        }
        actions={
          <>
            {isOwner ? (
              <button
                type="button"
                className="btn btn-secondary btn-md h-9 px-3 sm:h-10 sm:px-4"
                onClick={() => setShareOpen(true)}
              >
                <Share2 size={15} />
                <span className="hidden sm:inline">Share</span>
              </button>
            ) : null}
            <Menu
              trigger={
                <button type="button" className="btn btn-ghost btn-icon border border-line bg-card" aria-label="List menu">
                  <MoreHorizontal size={17} />
                </button>
              }
              actions={[
                ...(isOwner
                  ? [
                      {
                        label: 'List settings',
                        icon: <Settings2 size={15} />,
                        onSelect: () => setFormOpen(true),
                      },
                      list.archivedAt
                        ? {
                            label: 'Restore from archive',
                            icon: <ArchiveRestore size={15} />,
                            onSelect: () => void setArchived(false),
                          }
                        : {
                            label: 'Move to archive',
                            icon: <Archive size={15} />,
                            onSelect: () => void setArchived(true),
                          },
                      {
                        label: 'Delete list',
                        icon: <Trash2 size={15} />,
                        danger: true,
                        onSelect: () => setConfirmDelete(true),
                      },
                    ]
                  : [{ label: 'Close', icon: <ArrowLeft size={15} />, onSelect: () => window.history.back() }]),
              ]}
            />
          </>
        }
      />

      {canEdit ? (
        <form onSubmit={addFromInput} className="mt-5">
          <div className="flex items-center gap-2 rounded-2xl border border-line bg-card p-1.5 pl-3.5 shadow-card transition focus-within:border-clay/40 focus-within:ring-4 focus-within:ring-clay/10">
            <Plus size={18} className="shrink-0 text-muted" />
            <input
              ref={inputRef}
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
              className="min-w-0 flex-1 bg-transparent py-2 text-[14.5px] outline-none placeholder:text-muted/80"
              placeholder="Add something to the list…"
              maxLength={160}
              aria-label="New item"
            />
            <button
              type="button"
              onClick={() => setDialog({ mode: 'new', item: null })}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-paper-2 hover:text-ink"
              aria-label="Add with a photo or details"
              title="Add with a photo or details"
            >
              <ImagePlus size={17} />
            </button>
            <button
              type="submit"
              className="btn btn-primary btn-sm h-9 shrink-0 px-4"
              disabled={adding || !newTitle.trim()}
            >
              {adding ? <Loader2 size={13} className="animate-spin" /> : null}
              Add
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-5 flex items-center gap-2 rounded-2xl border border-line bg-paper-2/60 px-4 py-3 text-[12.5px] text-ink-2">
          <Eye size={15} className="shrink-0 text-muted" />
          You have view-only access. Ask the owner for edit rights to change this list.
        </div>
      )}

      <div className="mt-6 mb-2.5 flex items-center justify-between px-1">
        <p className="text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
          {activeItems.length ? `${activeItems.length} items` : 'Items'}
        </p>
        {checked > 0 && canEdit ? (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className={cn('text-[11.5px] font-medium text-muted transition hover:text-clay')}
          >
            Tidy bought ({checked})
          </button>
        ) : null}
      </div>

      {activeItems.length ? (
        <>
          {toBuy.length ? (
            <ItemsList
              items={toBuy}
              list={list}
              canEdit={canEdit}
              onToggle={toggle}
              onOpen={(item) => setDialog({ mode: 'edit', item })}
              onReorder={(ids) => reorderSection('buy', ids)}
            />
          ) : null}
          {bought.length ? (
            <>
              <div className="mt-5 mb-2 flex items-center gap-2.5 px-1">
                <span className="text-[10.5px] font-semibold tracking-[0.14em] text-muted uppercase">Bought</span>
                <span className="h-px flex-1 bg-line" />
                <span className="text-[11px] tabular-nums text-muted">{bought.length}</span>
              </div>
              <ItemsList
                items={bought}
                list={list}
                canEdit={canEdit}
                sortable={false}
                onToggle={toggle}
                onOpen={(item) => setDialog({ mode: 'edit', item })}
                onReorder={(ids) => reorderSection('bought', ids)}
              />
            </>
          ) : null}
        </>
      ) : (
        <div className="rounded-3xl border border-dashed border-line-strong/70 bg-card/40 px-6 py-14 text-center">
          <span className="text-[30px]">{deletedItems.length ? '🗑️' : list.emoji}</span>
          <p className="mt-2 text-[15px] font-medium text-ink">
            {deletedItems.length ? 'Everything here is in Recently deleted' : 'Nothing on this list yet'}
          </p>
          <p className="mx-auto mt-1 max-w-xs text-[12.5px] leading-relaxed text-muted">
            {deletedItems.length
              ? 'Restore something below, or add a new item above.'
              : canEdit
                ? 'Use the box above to add the first thing you are looking for.'
                : 'The owner has not added anything yet.'}
          </p>
        </div>
      )}

      <DeletedItemsSection
        items={deletedItems}
        canEdit={canEdit}
        onRestore={(item) => void restoreItem(item)}
        onPurge={(item) => setPurging(item)}
      />

      <SpentTotals items={activeItems} fallbackCurrency={list.currency} />

      <p className="mt-8 text-center text-[11px] text-muted">
        {canEdit ? 'Drag the handle to reorder · click an item for notes and photos' : 'Tap an item to see its details'}
      </p>

      {canEdit ? (
        <ListFormDialog
          open={formOpen}
          list={list}
          onClose={() => setFormOpen(false)}
          onSaved={(next) => setList(next)}
        />
      ) : null}

      {isOwner ? (
        <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} list={list} items={activeItems} />
      ) : null}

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
        onClose={() => {
          setPurchase(null)
          if (pendingArchive) {
            setPendingArchive(false)
            setArchivePrompt(true)
          }
        }}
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

      <Modal
        open={archivePrompt}
        onClose={() => setArchivePrompt(false)}
        title="Everything's bought 🎉"
        size="sm"
        footer={
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setArchivePrompt(false)}>
              Keep it here
            </button>
            <button type="button" className="btn btn-primary btn-sm px-4" onClick={() => void setArchived(true)}>
              <Archive size={14} />
              Move to archive
            </button>
          </>
        }
      >
        <p className="text-[14px] leading-relaxed text-ink-2">
          All {activeItems.length} items on “{list.title}” are ticked off. Move the list to your archive?
        </p>
        <p className="mt-2 text-[12px] leading-relaxed text-muted">
          Archived lists leave the main page but stay safe — you can restore one at any time.
        </p>
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete “${list.title}”?`}
        description="This removes the list and its items for everyone, including people you shared it with. This cannot be undone."
        confirmLabel="Delete list"
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => void deleteList()}
      />

      <ConfirmDialog
        open={confirmClear}
        title="Move the bought items to Recently deleted?"
        description={`${pluralize(checked, 'checked item')} will leave the list and sit in the Recently deleted section for 30 days, then disappear for good.`}
        confirmLabel="Move them"
        onClose={() => setConfirmClear(false)}
        onConfirm={() => void clearBought()}
      />

      <ConfirmDialog
        open={Boolean(purging)}
        title={`Delete “${purging?.title ?? ''}” forever?`}
        description="This removes the item for good. There is no restore after this."
        confirmLabel="Delete forever"
        onClose={() => setPurging(null)}
        onConfirm={() => purging && void purgeItem(purging)}
      />
    </div>
  )
}
