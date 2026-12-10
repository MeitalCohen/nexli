import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { Item, ShoppingList } from '../lib/types'
import { ItemRow } from './ItemRow'

export function ItemsList({
  items,
  list,
  canEdit,
  sortable = true,
  onToggle,
  onOpen,
  onReorder,
}: {
  items: Item[]
  list: ShoppingList
  canEdit: boolean
  sortable?: boolean
  onToggle: (item: Item) => void
  onOpen: (item: Item) => void
  onReorder: (orderedIds: string[]) => void
}) {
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
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis]}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <ItemRow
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
