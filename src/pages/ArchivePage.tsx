import { useMemo, useState } from 'react'
import { Archive, ArchiveRestore, ArrowLeft, Trash2 } from 'lucide-react'
import type { ListSummary } from '../lib/types'
import { formatDate, pluralize } from '../lib/utils'
import { usePageTitle } from '../lib/title'
import { useApp } from '../state/AppContext'
import { ConfirmDialog, EmojiTile, ProgressBar } from '../components/ui'

export function ArchivePage() {
  const { lists, listsLoading, backend, notify } = useApp()
  usePageTitle('Archive')
  const [deleting, setDeleting] = useState<ListSummary | null>(null)
  const [busy, setBusy] = useState(false)

  const archived = useMemo(
    () =>
      lists
        .filter((list) => list.archivedAt)
        .sort((a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? '')),
    [lists],
  )

  async function restore(list: ListSummary) {
    try {
      await backend.updateList({ kind: 'own', listId: list.id }, { archivedAt: null })
      notify(`“${list.title}” is back on your lists.`)
      window.location.hash = '#/'
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not restore that list.', 'error')
    }
  }

  async function remove() {
    if (!deleting) return
    setBusy(true)
    try {
      await backend.deleteList(deleting.id)
      notify('List deleted.')
      setDeleting(null)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete that list.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-5 pb-24 sm:px-6 sm:pt-7">
      <a href="#/" className="btn btn-ghost btn-sm -ml-2.5 mb-3 text-muted">
        <ArrowLeft size={15} />
        All lists
      </a>

      <div className="flex flex-col gap-2">
        <p className="text-[11px] font-semibold tracking-[0.18em] text-clay uppercase">Out of the way</p>
        <h1 className="text-[34px] leading-none sm:text-[40px]">Archive</h1>
        <p className="max-w-md text-[13.5px] leading-relaxed text-muted">
          Lists you have finished with. They keep their items and details, and you can bring one back whenever you
          need it.
        </p>
      </div>

      {!listsLoading && archived.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed border-line-strong/70 bg-card/40 px-6 py-16 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-paper-2 text-ink-2">
            <Archive size={22} />
          </span>
          <h2 className="mt-5 text-[24px]">Nothing archived yet</h2>
          <p className="mx-auto mt-1.5 max-w-sm text-[13px] leading-relaxed text-muted">
            Tick off every item on a list and Tally will offer to move it here — or use “Move to archive” in a list’s
            menu.
          </p>
          <a href="#/" className="btn btn-secondary btn-md mt-5">
            Back to your lists
          </a>
        </div>
      ) : null}

      <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {archived.map((list) => (
          <article
            key={list.id}
            className="animate-rise flex flex-col rounded-3xl border border-line bg-card p-5 shadow-card"
          >
            <div className="flex items-start gap-3">
              <EmojiTile emoji={list.emoji} color={list.color} size={44} />
              <div className="min-w-0 flex-1">
                {list.subject ? (
                  <p className="text-[10px] font-semibold tracking-[0.15em] text-muted uppercase">{list.subject}</p>
                ) : null}
                <a
                  href={`#/list/${list.id}`}
                  className="font-display text-[20px] leading-snug text-ink transition hover:text-clay"
                >
                  {list.title}
                </a>
              </div>
            </div>

            <div className="mt-4">
              <ProgressBar checked={list.checkedCount} total={list.itemCount} color={list.color} />
              <p className="mt-2 text-[11.5px] text-muted">
                {pluralize(list.itemCount, 'item')} · {list.checkedCount} bought
                {list.archivedAt ? ` · archived ${formatDate(list.archivedAt)}` : ''}
              </p>
            </div>

            {list.role === 'owner' ? (
              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm flex-1"
                  onClick={() => void restore(list)}
                >
                  <ArchiveRestore size={13} />
                  Restore
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm px-2.5 text-muted hover:bg-clay-soft hover:text-clay-deep"
                  onClick={() => setDeleting(list)}
                  aria-label={`Delete ${list.title}`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ) : (
              <div className="mt-4 flex items-center justify-between gap-2">
                <span className="chip bg-paper-2 text-ink-2">
                  Shared · {list.role === 'editor' ? 'can edit' : 'view only'}
                </span>
                <a href={`#/list/${list.id}`} className="btn btn-ghost btn-sm">
                  Open
                </a>
              </div>
            )}
          </article>
        ))}
      </div>

      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Delete “${deleting?.title ?? ''}”?`}
        description="The archived list and everything on it will be removed for good, including for people it was shared with."
        confirmLabel={busy ? 'Deleting…' : 'Delete list'}
        onClose={() => setDeleting(null)}
        onConfirm={() => void remove()}
      />
    </div>
  )
}
