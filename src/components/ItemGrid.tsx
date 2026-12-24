import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import type { Item, ShoppingList } from '../lib/types'
import { cn, colorTheme, formatPrice } from '../lib/utils'
import { useTheme } from '../state/ThemeContext'
import type { ItemsViewProps } from './ItemsView'
import { CheckBadge } from './ui'

/**
 * One picture, one small name underneath. Tapping opens the item, the corner
 * box ticks it off, and the little handle moves the picture when the list is
 * in manual order. The tile keeps `touch-action: auto` so a phone can still
 * scroll the wall of pictures.
 */
function ItemTile({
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
  const price = item.price !== null ? formatPrice(item.price, item.currency ?? list.currency) : ''

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 20 : undefined,
      }}
      className="group relative"
    >
      <div
        className={cn(
          'relative flex h-full flex-col overflow-hidden rounded-2xl border bg-card shadow-card transition-all duration-200',
          isDragging
            ? 'border-line-strong shadow-lift'
            : 'border-line-soft hover:border-line hover:shadow-lift',
          item.checked && 'bg-card/70',
        )}
      >
        <button
          type="button"
          onClick={onOpen}
          aria-label={`Open ${item.title}`}
          className="block w-full flex-1 cursor-pointer text-left"
        >
          <span
            className="relative block aspect-square w-full overflow-hidden"
            style={{ background: `linear-gradient(140deg, ${theme.from}, ${theme.to})` }}
          >
            {item.imageUrl ? (
              <img
                src={item.imageUrl}
                alt=""
                loading="lazy"
                draggable={false}
                className={cn(
                  'h-full w-full object-cover transition duration-300',
                  item.checked ? 'saturate-[0.75] opacity-65' : 'group-hover:scale-[1.03]',
                )}
              />
            ) : (
              <span
                className="flex h-full w-full items-center justify-center text-[28px] font-semibold"
                style={{ color: theme.ink }}
                aria-hidden
              >
                {item.title.trim().charAt(0).toUpperCase() || '?'}
              </span>
            )}
          </span>

          <span className="block px-2.5 pt-1.5 pb-2">
            <span
              className={cn(
                'line-clamp-2 block text-[12px] leading-snug font-medium',
                item.checked ? 'text-muted line-through decoration-line-strong' : 'text-ink',
              )}
            >
              {item.title}
            </span>
            {price ? (
              <span className="mt-0.5 block truncate text-[11px] tabular-nums text-muted">{price}</span>
            ) : null}
          </span>
        </button>

        {canDrag ? (
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            tabIndex={-1}
            aria-label={`Reorder ${item.title}`}
            title="Drag to arrange"
            className="absolute top-1.5 left-1.5 z-10 flex h-6 w-6 cursor-grab touch-none items-center justify-center rounded-full bg-card/90 text-muted opacity-100 shadow-card ring-1 ring-black/5 backdrop-blur-sm transition-opacity hover:text-ink active:cursor-grabbing sm:pointer-events-none sm:opacity-0 sm:group-hover:pointer-events-auto sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
          >
            <GripVertical size={13} />
          </button>
        ) : null}

        <span className="absolute top-1.5 right-1.5 z-10 flex rounded-[9px] bg-card/95 p-[3px] shadow-card ring-1 ring-black/5 backdrop-blur-sm">
          <CheckBadge checked={item.checked} color={list.color} onClick={onToggle} disabled={!canEdit} />
        </span>
      </div>
    </li>
  )
}

export function ItemGrid({ items, list, canEdit, sortable = true, onToggle, onOpen, onReorder }: ItemsViewProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const ids = items.map((item) => item.id)
    const from = ids.indexOf(String(active.id))
    const to = ids.indexOf(String(over.id))
    if (from < 0 || to < 0) return
    onReorder(arrayMove(ids, from, to))
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={items.map((item) => item.id)} strategy={rectSortingStrategy}>
        <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3">
          {items.map((item) => (
            <ItemTile
              key={item.id}
              item={item}
              list={list}
              canEdit={canEdit}
              canDrag={canEdit && sortable}
              onToggle={() => onToggle(item)}
              onOpen={() => onOpen(item)}
            />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  )
}
