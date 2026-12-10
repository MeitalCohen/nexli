import type {
  AppUser,
  OAuthProvider,
  Item,
  ItemPatch,
  ListColor,
  ListPatch,
  ListSummary,
  LoadedList,
  Member,
  NewItem,
  Scope,
  ShareLink,
  ShoppingList,
} from './types'

export type SignUpResult = { needsConfirmation: boolean }

export interface NewListInput {
  title: string
  subject: string
  emoji: string
  color: ListColor
  currency: string
}

/**
 * Everything the UI needs, in one shape. `local.ts` keeps it in localStorage,
 * `cloud.ts` talks to Supabase. Pages never care which one is running.
 */
export interface Backend {
  mode: 'local' | 'cloud'

  currentUser(): Promise<AppUser | null>
  onAuthStateChange(cb: (user: AppUser | null) => void): () => void
  signIn(email: string, password: string): Promise<void>
  signUp(email: string, password: string, name: string): Promise<SignUpResult>
  signInWithProvider(provider: OAuthProvider): Promise<void>
  signOut(): Promise<void>
  updateProfileName(name: string): Promise<void>

  listSummaries(): Promise<ListSummary[]>
  /** Persist the signed-in user's own arrangement of their lists. */
  setListOrder(orderedIds: string[]): Promise<void>
  loadList(scope: Scope): Promise<LoadedList | null>
  createList(input: NewListInput): Promise<ShoppingList>
  updateList(scope: Scope, patch: ListPatch): Promise<void>
  /** Owner only: removes the list for everyone it is shared with. */
  deleteList(listId: string): Promise<void>
  /**
   * Someone a list was shared with steps away: their own access goes, the list
   * stays with its owner. Never a substitute for `deleteList`.
   */
  leaveList(listId: string): Promise<void>

  addItem(scope: Scope, input: NewItem): Promise<Item>
  updateItem(scope: Scope, itemId: string, patch: ItemPatch): Promise<void>
  deleteItem(scope: Scope, itemId: string): Promise<void>
  reorderItems(scope: Scope, orderedIds: string[]): Promise<void>

  listMembers(listId: string): Promise<Member[]>
  addMember(listId: string, email: string, role: Member['role']): Promise<void>
  updateMemberRole(listId: string, email: string, role: Member['role']): Promise<void>
  removeMember(listId: string, email: string): Promise<void>
  getShareLink(listId: string): Promise<ShareLink | null>
  setShareLink(listId: string, role: ShareLink['role'], enabled: boolean): Promise<ShareLink | null>
  /** Replace a spent link with a fresh, unused token. */
  rotateShareLink(listId: string, role: ShareLink['role']): Promise<ShareLink>

  uploadImage(file: File): Promise<string>
  subscribeItems(listId: string, onChange: () => void): () => void

  /** Import one of your own lists into a different account (used by "copy shared list"). */
  importList(list: ShoppingList, items: Item[]): Promise<ShoppingList>
}
