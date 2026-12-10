import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { CalendarDays, GripVertical, Plus, StickyNote, Store } from 'lucide-react'
import type { Item, ShoppingList } from '../lib/types'
import { cn, colorTheme, formatDate, formatPrice } from '../lib/utils'
import { useTheme } from '../state/ThemeContext'
import { CheckBadge } from './ui'

export function ItemRow({
  item,
  list,
  canEdit,
  canDrag,
  onToggle,
  onOpen,
}: {
  item: Item
  list: ShoppingList
  canEdit: boolean
  canDrag: boolean
  onToggle: () => void
  onOpen: () => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: !canDrag,
  })
  const { resolved } = useTheme()
  const theme = colorTheme(list.color, resolved === 'dark')
  const hasPurchase = Boolean(item.store || item.purchasedAt || item.price !== null)

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 20 : undefined,
      }}
      className={cn(
        'group relative flex items-center gap-2 rounded-2xl border bg-card py-2.5 pr-3 pl-1.5 transition-colors sm:gap-2.5 sm:py-3 sm:pr-4 sm:pl-2',
        isDragging
          ? 'border-line-strong shadow-lift'
          : 'border-line-soft hover:border-line hover:shadow-[0_1px_2px_rgba(36,31,25,0.03)]',
        item.checked && 'bg-card/70',
      )}
    >
      {canDrag ? (
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          className="flex h-8 w-4 shrink-0 cursor-grab touch-none items-center justify-center text-line-strong opacity-40 transition-opacity group-hover:opacity-100 hover:text-muted active:cursor-grabbing"
          aria-label={`Reorder ${item.title}`}
          tabIndex={-1}
        >
          <GripVertical size={15} />
        </button>
      ) : (
        <span className="w-2 shrink-0" />
      )}

      <CheckBadge checked={item.checked} color={list.color} onClick={onToggle} disabled={!canEdit} />

      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            onOpen()
          }
        }}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl outline-none"
      >
        {item.imageUrl ? (
          <img
            src={item.imageUrl}
            alt=""
            loading="lazy"
            className={cn(
              'h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-black/5 transition',
              item.checked && 'opacity-70 saturate-[0.75]',
            )}
          />
        ) : (
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[15px] font-semibold"
            style={{ background: theme.soft, color: theme.ink }}
            aria-hidden
          >
            {item.title.trim().charAt(0).toUpperCase() || '?'}
          </span>
        )}

        <div className="min-w-0 flex-1 py-0.5">
          <div className="flex items-baseline gap-2">
            <p
              className={cn(
                'truncate text-[14.5px] leading-snug font-medium transition-colors',
                item.checked ? 'text-ink-2 line-through decoration-line-strong decoration-[1.5px]' : 'text-ink',
              )}
            >
              {item.title}
            </p>
          </div>

          {item.note ? (
            <p className="mt-0.5 flex items-center gap-1 truncate text-[12.5px] leading-snug text-muted">
              <StickyNote size={11} className="shrink-0" />
              <span className="truncate">{item.note}</span>
            </p>
          ) : null}

          {item.checked ? (
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {item.store ? (
                <span className="chip bg-paper-2 text-ink-2">
                  <Store size={10.5} />
                  {item.store}
                </span>
              ) : null}
              {item.purchasedAt ? (
                <span className="chip bg-paper-2 text-ink-2">
                  <CalendarDays size={10.5} />
                  {formatDate(item.purchasedAt)}
                </span>
              ) : null}
              {item.price !== null ? (
                <span
                  className="chip font-semibold tabular-nums"
                  style={{ background: theme.soft, color: theme.ink }}
                >
                  {formatPrice(item.price, item.currency ?? list.currency)}
                </span>
              ) : null}
              {!hasPurchase && canEdit ? (
                <span className="chip border border-dashed border-line-strong text-muted transition-colors group-hover:border-clay/40 group-hover:text-clay">
                  <Plus size={10.5} />
                  Where &amp; when?
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </li>
  )
}
