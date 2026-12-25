import type { Item, ShoppingList } from '../src/lib/types'

export function makeList(partial: Partial<ShoppingList> = {}): ShoppingList {
  return {
    id: 'list-1',
    title: 'Groceries',
    subject: 'Home',
    emoji: '🛒',
    color: 'clay',
    currency: 'USD',
    ownerId: 'owner-1',
    ownerName: 'Meital',
    role: 'owner',
    archivedAt: null,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    ...partial,
  }
}

export function makeItem(partial: Partial<Item> & { title: string }): Item {
  return {
    id: partial.id ?? `item-${partial.title.toLowerCase().replace(/\s+/g, '-')}`,
    listId: partial.listId ?? 'list-1',
    title: partial.title,
    imageUrl: partial.imageUrl ?? null,
    note: partial.note ?? '',
    checked: partial.checked ?? false,
    checkedAt: partial.checkedAt ?? null,
    store: partial.store ?? null,
    purchasedAt: partial.purchasedAt ?? null,
    price: partial.price ?? null,
    currency: partial.currency ?? null,
    position: partial.position ?? 0,
    deletedAt: partial.deletedAt ?? null,
    createdBy: partial.createdBy ?? 'owner-1',
    createdByName: partial.createdByName ?? 'Meital',
    createdAt: partial.createdAt ?? '2025-01-01T00:00:00.000Z',
  }
}
