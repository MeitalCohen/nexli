import { useEffect, useMemo, useState } from 'react'
import { Archive, Plus, Search, Sparkles } from 'lucide-react'
import type { ListSummary } from '../lib/types'
import { pluralize } from '../lib/utils'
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

export function HomePage() {
  const { lists, listsLoading, refreshLists, backend, notify, mode } = useApp()
  const [query, setQuery] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [deleting, setDeleting] = useState<ListSummary | null>(null)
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

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-8 pb-20 sm:px-6 sm:pt-12">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-clay uppercase">
            {mode === 'local' ? 'Your browser collection' : 'Your collection'}
          </p>
          <h1 className="mt-1.5 text-[36px] leading-none sm:text-[44px]">Lists</h1>
          <p className="mt-2 max-w-md text-[13.5px] leading-relaxed text-muted">
            {activeLists.length
              ? `${pluralize(activeLists.length, 'list')} · ${totals.items} things to gather · ${totals.bought} already bought.`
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

      {activeLists.length >= 3 ? (
        <div className="relative mt-7 max-w-sm">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
          <input
            className="field rounded-full bg-card pl-9"
            placeholder="Find a list…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Find a list"
          />
        </div>
      ) : null}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {listsLoading && activeLists.length === 0 ? (
          <>
            <CardSkeleton />
            <CardSkeleton />
            <CardSkeleton />
          </>
        ) : (
          visible.map((list, index) => (
            <div key={list.id} className="animate-rise" style={{ animationDelay: `${Math.min(index, 6) * 45}ms` }}>
              <ListCard list={list} onDelete={list.role === 'owner' ? setDeleting : undefined} />
            </div>
          ))
        )}
      </div>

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

      <p className="mt-14 text-center text-[11.5px] text-muted">
        {mode === 'local'
          ? 'Demo mode · everything is stored in this browser only'
          : 'Your lists sync with Supabase — open on any device'}
      </p>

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
    </div>
  )
}
