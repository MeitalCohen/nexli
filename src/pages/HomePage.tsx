import { useEffect, useMemo, useState } from 'react'
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Archive, GripVertical, Plus, Search, Sparkles, X } from 'lucide-react'
import type { ListSummary } from '../lib/types'
import { cn, pluralize } from '../lib/utils'
import { usePageTitle } from '../lib/title'
import { APP_VERSION, fullBuildLabel } from '../lib/version'
import { useApp } from '../state/AppContext'
import { ListCard } from '../components/ListCard'
import { ListFormDialog } from '../components/ListFormDialog'
import { ConfirmDialog } from '../components/ui'

function CardSkeleton() {
  return (
    <div className="rounded-3xl border border-line bg-card p-5">
      <div className="h-12 w-12 animate-pulse rounded-2xl bg-paper-2" />
      <div className="mt-5 h-2.5 w-16 animate-pulse rounded-full bg-paper-2" />
      <div className="mt-2 h-5 w-2/3 animate-pulse rounded-full bg-paper-2" />
      <div className="mt-6 h-1.5 w-full animate-pulse rounded-full bg-paper-2" />
      <div className="mt-3 h-3 w-1/2 animate-pulse rounded-full bg-paper-2" />
    </div>
  )
}

export function SortableListCard({
  list,
  onDelete,
  onRemove,
  sortable,
  index,
}: {
  list: ListSummary
  onDelete?: (list: ListSummary) => void
  onRemove?: (list: ListSummary) => void
  sortable: boolean
  index: number
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: list.id,
    disabled: !sortable,
  })

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 30 : undefined,
      }}
      className={cn('relative', isDragging && 'z-30')}
    >
      <div className="animate-rise" style={{ animationDelay: `${Math.min(index, 6) * 45}ms` }}>
        <ListCard
          list={list}
          onDelete={onDelete}
          onRemove={onRemove}
          dragHandle={
            sortable ? (
              <button
                type="button"
                ref={setActivatorNodeRef}
                {...attributes}
                {...listeners}
                className={cn(
                  'flex h-8 w-8 cursor-grab touch-none items-center justify-center rounded-full text-muted/60 transition',
                  'hover:bg-paper-2 hover:text-ink active:cursor-grabbing',
                  isDragging && 'bg-paper-2 text-ink',
                )}
                aria-label={`Reorder ${list.title}`}
                title="Drag to arrange"
              >
                <GripVertical size={15} />
              </button>
            ) : null
          }
        />
      </div>
    </div>
  )
}

export function HomePage() {
  const { lists, listsLoading, refreshLists, reorderLists, backend, notify, mode } = useApp()
  usePageTitle()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const [query, setQuery] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [deleting, setDeleting] = useState<ListSummary | null>(null)
  const [removing, setRemoving] = useState<ListSummary | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void refreshLists()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const activeLists = useMemo(() => lists.filter((list) => !list.archivedAt), [lists])
  const archivedCount = lists.length - activeLists.length

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return activeLists
    return activeLists.filter(
      (list) => list.title.toLowerCase().includes(term) || list.subject.toLowerCase().includes(term),
    )
  }, [activeLists, query])

  const isFiltering = query.trim().length > 0

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const ids = visible.map((list) => list.id)
    const from = ids.indexOf(String(active.id))
    const to = ids.indexOf(String(over.id))
    if (from < 0 || to < 0) return
    reorderLists(arrayMove(ids, from, to))
  }

  const totals = useMemo(
    () => ({
      items: activeLists.reduce((sum, list) => sum + list.itemCount, 0),
      bought: activeLists.reduce((sum, list) => sum + list.checkedCount, 0),
    }),
    [activeLists],
  )

  async function confirmDelete() {
    if (!deleting) return
    setBusy(true)
    try {
      await backend.deleteList(deleting.id)
      await refreshLists()
      notify('List deleted.')
      setDeleting(null)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete that list.', 'error')
    } finally {
      setBusy(false)
    }
  }

  /**
   * A shared list belongs to its author. "Removing" it only takes away this
   * person's own access — the list and its items stay where they are.
   */
  async function confirmRemove() {
    if (!removing) return
    const { id, title } = removing
    setBusy(true)
    try {
      await backend.leaveList(id)
      await refreshLists()
      notify(`“${title}” was removed from your lists. The owner still has it.`)
      setRemoving(null)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not remove that list from your lists.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-8 pb-20 sm:px-6 sm:pt-12">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-clay uppercase">
            {mode === 'local' ? 'Your collection' : 'Your collection'}
          </p>
          <h1 className="mt-1.5 text-[36px] leading-none sm:text-[44px]">Your lists</h1>
          <p className="mt-2 max-w-md text-[13.5px] leading-relaxed text-muted">
            {activeLists.length
              ? `${pluralize(activeLists.length, 'list')} · ${totals.items} things to get · ${totals.bought} already bought.`
              : 'Shopping lists, game shelves, birthday ideas — one tidy place for all of it.'}
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
          {archivedCount > 0 ? (
            <a href="#/archive" className="btn btn-secondary btn-lg">
              <Archive size={16} />
              Archive
              <span className="chip bg-paper-2 text-ink-2">{archivedCount}</span>
            </a>
          ) : null}
          <button type="button" className="btn btn-primary btn-lg" onClick={() => setFormOpen(true)}>
            <Plus size={17} strokeWidth={2.5} />
            New list
          </button>
        </div>
      </div>

      {activeLists.length > 0 ? (
        <div className="relative mt-7 max-w-sm">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
          <input
            className="field rounded-full bg-card pr-9 pl-9"
            placeholder="Search lists…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search lists"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute top-1/2 right-2.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted transition hover:bg-paper-2 hover:text-ink"
              aria-label="Clear search"
            >
              <X size={13} />
            </button>
          ) : null}
        </div>
      ) : null}

      {activeLists.length > 1 && !isFiltering ? (
        <p className="mt-5 flex items-center gap-1.5 text-[11.5px] text-muted">
          <GripVertical size={12} className="text-muted/70" />
          Drag the handle on a card to arrange your lists.
        </p>
      ) : null}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={visible.map((list) => list.id)} strategy={rectSortingStrategy}>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {listsLoading && activeLists.length === 0 ? (
              <>
                <CardSkeleton />
                <CardSkeleton />
                <CardSkeleton />
              </>
            ) : (
              visible.map((list, index) => (
                <SortableListCard
                  key={list.id}
                  list={list}
                  index={index}
                  sortable={!isFiltering && visible.length > 1}
                  onDelete={list.role === 'owner' ? setDeleting : undefined}
                  onRemove={list.role === 'owner' ? undefined : setRemoving}
                />
              ))
            )}
          </div>
        </SortableContext>
      </DndContext>

      {!listsLoading && activeLists.length === 0 ? (
        <div className="mt-6 overflow-hidden rounded-3xl border border-dashed border-line-strong/80 bg-card/50 px-6 py-16 text-center">
          <div className="mx-auto flex w-fit -space-x-3">
            {['🎲', '🛒', '🎁'].map((emoji, index) => (
              <span
                key={emoji}
                className="flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-card text-[24px] shadow-card"
                style={{ transform: `rotate(${(index - 1) * 5}deg)` }}
              >
                {emoji}
              </span>
            ))}
          </div>
          <h2 className="mt-6 text-[26px]">
            {archivedCount > 0 ? 'Everything is in the archive' : 'Start with one list'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-muted">
            {archivedCount > 0
              ? 'Your finished lists are waiting in the archive. Restore one, or start something new.'
              : 'Board games, weekly groceries, a birthday. Add things, tick them off, and keep the details of what you bought.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {archivedCount > 0 ? (
              <a href="#/archive" className="btn btn-secondary btn-md">
                <Archive size={15} />
                Open archive
              </a>
            ) : null}
            <button type="button" className="btn btn-primary btn-md" onClick={() => setFormOpen(true)}>
              <Sparkles size={15} />
              {archivedCount > 0 ? 'New list' : 'Create your first list'}
            </button>
          </div>
        </div>
      ) : null}

      {!listsLoading && activeLists.length > 0 && visible.length === 0 ? (
        <p className="mt-10 text-center text-[13.5px] text-muted">
          Nothing matches “{query}”.
        </p>
      ) : null}

      <footer className="mt-16 border-t border-line/70 pt-6 pb-2">
        <div className="flex flex-col items-center justify-between gap-2.5 text-[11.5px] text-muted sm:flex-row">
          <span className="text-[11.5px] font-medium">
            © {new Date().getFullYear()} Nexli
            <span className="mx-1.5 text-muted/60" aria-hidden>
              ·
            </span>
            <span className="font-normal" title={fullBuildLabel()}>
              v{APP_VERSION}
            </span>
          </span>
          <span className="hidden sm:inline">Every list, one calm place.</span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-sage" aria-hidden />
            {mode === 'local' ? 'Saved in this browser' : 'Synced with Supabase'}
          </span>
        </div>
      </footer>

      <ListFormDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={(created) => {
          void refreshLists()
          window.location.hash = `#/list/${created.id}`
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Delete “${deleting?.title ?? ''}”?`}
        description="The list and everything on it will be removed for everyone it is shared with. This cannot be undone."
        confirmLabel={busy ? 'Deleting…' : 'Delete list'}
        onClose={() => setDeleting(null)}
        onConfirm={() => void confirmDelete()}
      />

      <ConfirmDialog
        open={Boolean(removing)}
        title={`Remove “${removing?.title ?? ''}” from your lists?`}
        description={
          <>
            <p>
              “{removing?.title ?? ''}” was shared with you by{' '}
              <strong className="font-medium text-ink">{removing?.ownerName || 'its owner'}</strong>, so only they
              can delete it.
            </p>
            <p>
              Removing it takes it off <strong className="font-medium text-ink">your</strong> lists and ends your
              access. The list and everything on it stay exactly where they are for the owner and anyone else it is
              shared with.
            </p>
          </>
        }
        confirmLabel={busy ? 'Removing…' : 'Remove from my lists'}
        cancelLabel="Keep it"
        onClose={() => setRemoving(null)}
        onConfirm={() => void confirmRemove()}
      />
    </div>
  )
}
