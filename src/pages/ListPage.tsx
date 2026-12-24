import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowDownAZ,
  ArrowLeft,
  ArrowUpDown,
  CalendarPlus,
  CircleAlert,
  Eye,
  GripVertical,
  ImagePlus,
  Loader2,
  LogOut,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  Share2,
  Sparkles,
  Trash2,
  Users,
  WandSparkles,
  X,
} from 'lucide-react'
import type { Item, Scope } from '../lib/types'
import { cn, contributorList, findDuplicateItem, orderItems, pluralize, withPositions } from '../lib/utils'
import { usePageTitle } from '../lib/title'
import { useApp } from '../state/AppContext'
import { useListData } from '../hooks/useListData'
import { useItemSort } from '../hooks/useItemSort'
import { useItemView } from '../hooks/useItemView'
import { useAutoPictures } from '../hooks/useAutoPictures'
import { findBestPicture, rememberCredit } from '../lib/picture-search'
import { ItemsView } from '../components/ItemsView'
import { ViewToggle } from '../components/ViewToggle'
import { ListHeader } from '../components/ListHeader'
import { DeletedItemsSection } from '../components/DeletedItemsSection'
import { SpentTotals } from '../components/SpentTotals'
import { ListFormDialog } from '../components/ListFormDialog'
import { ShareDialog } from '../components/ShareDialog'
import { ItemDialog, type ItemDraft } from '../components/ItemDialog'
import { PurchaseDialog } from '../components/PurchaseDialog'
import { BoughtHeading, ConfirmDialog, Menu, Modal } from '../components/ui'

export function ListPage({ listId }: { listId: string }) {
  const { backend, notify, refreshLists } = useApp()
  const scope = useMemo<Scope>(() => ({ kind: 'own', listId }), [listId])
  const { status, list, items, setItems, setList, markBusy, error } = useListData(scope)
  usePageTitle(list?.title)

  const [formOpen, setFormOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [purging, setPurging] = useState<Item | null>(null)
  const [archivePrompt, setArchivePrompt] = useState(false)
  const [purchase, setPurchase] = useState<Item | null>(null)
  const [pendingArchive, setPendingArchive] = useState(false)
  const [dialog, setDialog] = useState<{ mode: 'new' | 'edit'; item: Item | null } | null>(null)
  const [newTitle, setNewTitle] = useState('')
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [sortMode, setSortMode] = useItemSort(listId)
  const [viewMode, setViewMode] = useItemView(listId)
  const [autoPictures, setAutoPictures] = useAutoPictures(listId)
  const [picturesBusy, setPicturesBusy] = useState(false)
  const findingPictures = useRef(false)
  const triedPictures = useRef(new Set<string>())
  const inputRef = useRef<HTMLInputElement>(null)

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
  const canEdit = list?.role !== 'viewer'
  const isOwner = list?.role === 'owner'
  const missingPictures = activeItems.filter((item) => !item.imageUrl).length

  /** Looks pictures up for the given items and saves the best match to each. */
  const attachPictures = useCallback(
    async (targets: Item[], options: { cap?: number } = {}): Promise<number> => {
      if (findingPictures.current) return 0
      findingPictures.current = true
      setPicturesBusy(true)
      const hint = list ? list.subject || list.title : undefined
      let attached = 0
      try {
        for (const item of targets.slice(0, options.cap ?? targets.length)) {
          triedPictures.current.add(item.id)
          // No picture is better than a wrong one: only take a confident match,
          // and let people pick the rest by hand.
          const best = await findBestPicture(item.title, { hint, requireNameAtStart: true })
          if (!best) continue
          try {
            await backend.updateItem(scope, item.id, { imageUrl: best.url })
          } catch {
            continue
          }
          rememberCredit(best)
          setItems((current) =>
            current.map((entry) => (entry.id === item.id ? { ...entry, imageUrl: best.url } : entry)),
          )
          attached += 1
        }
      } finally {
        findingPictures.current = false
        setPicturesBusy(false)
      }
      return attached
    },
    [backend, list, scope, setItems],
  )

  /** The one-off action: look for pictures for everything that is missing one. */
  async function findMissingPictures() {
    const targets = activeItems.filter((item) => !item.imageUrl)
    if (!targets.length) {
      notify('Every item already has a picture.')
      return
    }
    const attached = await attachPictures(targets, { cap: 24 })
    const left = targets.length - attached
    if (attached && left) {
      notify(`Added ${pluralize(attached, 'picture')} — ${left} left to pick by hand.`, 'success')
    } else if (attached) {
      notify(`Added ${pluralize(attached, 'picture')}.`, 'success')
    } else {
      notify('No confident matches — open an item and pick a picture.', 'error')
    }
  }

  // With the switch on, new items get a picture without being asked.
  useEffect(() => {
    if (!autoPictures || !canEdit || !list) return
    const targets = activeItems.filter((item) => !item.imageUrl && !triedPictures.current.has(item.id))
    if (!targets.length) return
    void attachPictures(targets, { cap: 8 }).then((attached) => {
      if (attached) notify(`Found ${pluralize(attached, 'picture')} automatically.`, 'success')
    })
  }, [autoPictures, activeItems, attachPictures, canEdit, list, notify])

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

  /**
   * The list belongs to someone else, so the most a shared person can do is
   * step away: their own access goes, the list itself stays untouched.
   */
  async function leaveList() {
    if (!list) return
    const { id, title } = list
    setConfirmLeave(false)
    markBusy(true)
    try {
      await backend.leaveList(id)
      await refreshLists()
      notify(`“${title}” was removed from your lists. The owner still has it.`)
      window.location.hash = '#/'
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not remove that list from your lists.', 'error')
    } finally {
      markBusy(false)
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
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-md h-9 px-3 sm:h-10 sm:px-4"
                onClick={() => setShareOpen(true)}
                aria-label="People with access"
                title="People with access"
              >
                <Users size={15} />
                <span className="hidden sm:inline">People</span>
              </button>
            )}
            <Menu
              trigger={
                <button type="button" className="btn btn-ghost btn-icon border border-line bg-card" aria-label="List menu">
                  <MoreHorizontal size={17} />
                </button>
              }
              actions={[
                ...(canEdit
                  ? [
                      {
                        label: 'Find missing pictures',
                        icon: <Sparkles size={15} />,
                        disabled: !missingPictures || picturesBusy,
                        onSelect: () => void findMissingPictures(),
                      },
                      {
                        label: autoPictures ? 'Auto pictures: on' : 'Auto pictures: off',
                        icon: <WandSparkles size={15} />,
                        selected: autoPictures,
                        onSelect: () => setAutoPictures(!autoPictures),
                      },
                    ]
                  : []),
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
                  : [
                      {
                        label: 'Remove from my lists',
                        icon: <LogOut size={15} />,
                        danger: true,
                        onSelect: () => setConfirmLeave(true),
                      },
                      { label: 'Close', icon: <ArrowLeft size={15} />, onSelect: () => window.history.back() },
                    ]),
              ]}
            />
          </>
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
          You have view-only access. Ask the owner for edit rights to change this list.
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

      {viewMode === 'grid' && canEdit && missingPictures > 0 ? (
        <button
          type="button"
          onClick={() => void findMissingPictures()}
          disabled={picturesBusy}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-line-strong/70 bg-card/40 px-4 py-2.5 text-[12px] font-medium text-muted transition hover:border-clay/40 hover:text-clay disabled:opacity-70"
        >
          {picturesBusy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
          {picturesBusy
            ? 'Looking for pictures…'
            : `${pluralize(missingPictures, 'item')} without a picture — find some`}
        </button>
      ) : null}

      <div className="mt-4 mb-2.5 flex items-center justify-between px-1">
        <p className="text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
          {activeItems.length
            ? term
              ? `${visibleOpen.length + visibleBought.length} of ${activeItems.length} items`
              : `${activeItems.length} items`
            : 'Items'}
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

      {activeItems.length === 0 ? (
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

      {canEdit ? (
        <ListFormDialog
          open={formOpen}
          list={list}
          onClose={() => setFormOpen(false)}
          onSaved={(next) => setList(next)}
        />
      ) : null}

      <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} list={list} items={activeItems} />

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
        open={confirmLeave}
        title={`Remove “${list.title}” from your lists?`}
        description={
          <>
            <p>
              “{list.title}” was shared with you by{' '}
              <strong className="font-medium text-ink">{list.ownerName || 'its owner'}</strong>, so only they can
              delete it.
            </p>
            <p>
              Removing it takes it off <strong className="font-medium text-ink">your</strong> lists and ends your
              access. The list and everything on it stay exactly where they are for the owner and anyone else it is
              shared with.
            </p>
          </>
        }
        confirmLabel="Remove from my lists"
        cancelLabel="Keep it"
        onClose={() => setConfirmLeave(false)}
        onConfirm={() => void leaveList()}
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
