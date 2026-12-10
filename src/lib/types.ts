export type Role = 'owner' | 'editor' | 'viewer'

export type OAuthProvider = 'google' | 'facebook'

export type ListColor = 'clay' | 'sage' | 'amber' | 'ocean' | 'plum' | 'ink'

export interface AppUser {
  id: string
  email: string
  name?: string | null
}

export interface ShoppingList {
  id: string
  title: string
  subject: string
  emoji: string
  color: ListColor
  currency: string
  ownerId: string
  ownerName: string | null
  role: Role
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface ListSummary extends ShoppingList {
  itemCount: number
  checkedCount: number
  coverImages: string[]
}

export interface Item {
  id: string
  listId: string
  title: string
  imageUrl: string | null
  note: string
  checked: boolean
  checkedAt: string | null
  store: string | null
  purchasedAt: string | null
  price: number | null
  currency: string | null
  position: number
  deletedAt: string | null
  createdBy: string | null
  createdByName: string | null
  createdAt: string
}

export interface Member {
  email: string
  role: Exclude<Role, 'owner'>
  /** Known when the person has set a name, or in demo mode when they are simulated. */
  name?: string | null
  userId?: string | null
}

export interface Contributor {
  id: string
  name: string
  count: number
}

export interface ShareLink {
  token: string
  role: Exclude<Role, 'owner'>
  usedAt: string | null
}

/** A list plus its items, as loaded by any page. */
export interface LoadedList {
  list: ShoppingList
  items: Item[]
}

export type ListPatch = Partial<
  Pick<ShoppingList, 'title' | 'subject' | 'emoji' | 'color' | 'currency' | 'archivedAt'>
>

export type ItemPatch = Partial<
  Pick<
    Item,
    | 'title'
    | 'imageUrl'
    | 'note'
    | 'checked'
    | 'checkedAt'
    | 'store'
    | 'purchasedAt'
    | 'price'
    | 'currency'
    | 'deletedAt'
  >
>

/** Where a page is reading a list from: your own account or a public share token. */
export type Scope = { kind: 'own'; listId: string } | { kind: 'share'; token: string }

export interface NewItem {
  title: string
  imageUrl?: string | null
  note?: string
  checked?: boolean
  checkedAt?: string | null
  store?: string | null
  purchasedAt?: string | null
  price?: number | null
  currency?: string | null
}
