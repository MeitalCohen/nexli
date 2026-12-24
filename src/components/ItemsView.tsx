import type { Item, ShoppingList } from '../lib/types'
import type { ItemView } from '../hooks/useItemView'
import { ItemGrid } from './ItemGrid'
import { ItemsList } from './ItemsList'

export interface ItemsViewProps {
  items: Item[]
  list: ShoppingList
  canEdit: boolean
  /** Manual order + no search, so dragging is meaningful. */
  sortable?: boolean
  onToggle: (item: Item) => void
  onOpen: (item: Item) => void
  onReorder: (orderedIds: string[]) => void
}

/** The same items, either as rows or as pictures. */
export function ItemsView({ view, ...props }: ItemsViewProps & { view: ItemView }) {
  return view === 'grid' ? <ItemGrid {...props} /> : <ItemsList {...props} />
}
