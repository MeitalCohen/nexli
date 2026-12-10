import { useEffect, useState } from 'react'
import { ChevronDown, Trash2, Undo2 } from 'lucide-react'
import type { Item } from '../lib/types'
import { cn, deletedDaysLeft, formatDate } from '../lib/utils'

function deletedLabel(iso: string | null): string {
  if (!iso) return 'Deleted'
  const then = new Date(iso)
  const today = new Date()
  if (then.toDateString() === today.toDateString()) return 'Deleted today'
  const yesterday = new Date(today.getTime() - 86_400_000)
  if (then.toDateString() === yesterday.toDateString()) return 'Deleted yesterday'
  return `Deleted ${formatDate(iso)}`
}

/**
 * Everything deleted from this list, kept at the bottom for 30 days so a wrong
 * tap is never final. Only then is it removed for good.
 */
export function DeletedItemsSection({
  items,
  canEdit,
  onRestore,
  onPurge,
}: {
  items: Item[]
  canEdit: boolean
  onRestore: (item: Item) => void
  onPurge: (item: Item) => void
}) {
  const [open, setOpen] = useState(true)
  const [seen, setSeen] = useState(items.length)

  useEffect(() => {
    if (items.length > seen) setOpen(true)
    setSeen(items.length)
  }, [items.length, seen])

  if (items.length === 0) return null

  return (
    <section className="mt-7 overflow-hidden rounded-2xl border border-dashed border-line-strong/70 bg-paper-2/30">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2">
          <Trash2 size={13} className="text-muted" />
          <span className="text-[12px] font-semibold tracking-[0.12em] text-ink-2 uppercase">Recently deleted</span>
          <span className="chip bg-card text-muted">{items.length}</span>
        </span>
        <span className="flex items-center gap-2 text-[11px] text-muted">
          Kept for 30 days
          <ChevronDown size={14} className={cn('transition-transform duration-200', open && 'rotate-180')} />
        </span>
      </button>

      {open ? (
        <ul className="space-y-0.5 px-2 pb-2">
          {items.map((item) => {
            const left = deletedDaysLeft(item.deletedAt)
            return (
              <li
                key={item.id}
                className="group flex items-center gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-card/70"
              >
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt=""
                    loading="lazy"
                    className="h-8 w-8 shrink-0 rounded-lg object-cover opacity-60 grayscale"
                  />
                ) : (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-card text-[11px] font-semibold text-muted">
                    {item.title.trim().charAt(0).toUpperCase() || '?'}
                  </span>
                )}

                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] text-muted line-through decoration-line-strong">
                    {item.title}
                  </p>
                  <p className="text-[10.5px] text-muted/85">
                    {deletedLabel(item.deletedAt)} · {left === 1 ? '1 day left' : `${left} days left`}
                  </p>
                </div>

                {canEdit ? (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm px-2 text-[11.5px]"
                      onClick={() => onRestore(item)}
                      title="Put it back on the list"
                    >
                      <Undo2 size={12.5} />
                      Restore
                    </button>
                    <button
                      type="button"
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-muted transition-colors hover:bg-clay-soft hover:text-clay-deep"
                      onClick={() => onPurge(item)}
                      aria-label={`Delete ${item.title} permanently`}
                      title="Delete permanently"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}
    </section>
  )
}
