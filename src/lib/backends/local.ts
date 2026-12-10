import { blobToDataUrl, compressImage, emojiArt } from '../image'
import type { Backend, NewListInput, SignUpResult } from '../backend'
import type {
  AppUser,
  Item,
  ItemPatch,
  ListPatch,
  ListSummary,
  LoadedList,
  Member,
  NewItem,
  Scope,
  ShareLink,
  ShoppingList,
} from '../types'
import { isPurgeable, nowIso, uid } from '../utils'

const KEY = 'nexli.local.v1'
/** The app has been renamed before; carry demo data over from either old key. */
const LEGACY_KEYS = ['tally.local.v1', 'gather.local.v1']
const LOCAL_USER: AppUser = { id: 'local-user', email: 'you@this-browser', name: 'You' }

/** A person the owner has given access to, kept alongside the list in demo mode. */
interface LocalMember {
  listId: string
  email: string
  role: Member['role']
}

interface LocalDB {
  lists: ShoppingList[]
  items: Item[]
  members?: LocalMember[]
  profile?: { name: string }
  listOrder?: string[]
}

function emptyDB(): LocalDB {
  return { lists: [], items: [], members: [], profile: { name: '' } }
}

function profileName(db: LocalDB): string {
  return db.profile?.name?.trim() || 'You'
}

function readStored(): string | null {
  try {
    const current = localStorage.getItem(KEY)
    if (current) return current
    for (const legacyKey of LEGACY_KEYS) {
      const legacy = localStorage.getItem(legacyKey)
      if (!legacy) continue
      localStorage.setItem(KEY, legacy)
      localStorage.removeItem(legacyKey)
      return legacy
    }
  } catch {
    /* storage can be unavailable */
  }
  return null
}

function readDB(): LocalDB {
  try {
    const raw = readStored()
    if (!raw) return seedDB()
    const parsed = JSON.parse(raw) as LocalDB
    if (!parsed || !Array.isArray(parsed.lists) || !Array.isArray(parsed.items)) return seedDB()
    if (!parsed.profile) parsed.profile = { name: '' }
    if (!Array.isArray(parsed.members)) parsed.members = []
    // Deleted items linger for 30 days, then quietly disappear for good.
    const kept = parsed.items.filter((item) => !isPurgeable(item.deletedAt ?? null))
    if (kept.length !== parsed.items.length) {
      parsed.items = kept
      writeDB(parsed)
    }
    return parsed
  } catch {
    return seedDB()
  }
}

function writeDB(db: LocalDB) {
  localStorage.setItem(KEY, JSON.stringify(db))
  window.dispatchEvent(new Event('nexli:local-change'))
}

function seedDB(): LocalDB {
  const db = emptyDB()
  const make = (
    title: string,
    subject: string,
    emoji: string,
    color: ShoppingList['color'],
    currency: string,
    rows: Array<Partial<Item> & { title: string }>,
  ) => {
    const list: ShoppingList = {
      id: uid(),
      title,
      subject,
      emoji,
      color,
      currency,
      ownerId: LOCAL_USER.id,
      ownerName: 'You',
      role: 'owner',
      archivedAt: null,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    db.lists.push(list)
    rows.forEach((row, index) => {
      db.items.push({
        id: uid(),
        listId: list.id,
        title: row.title,
        imageUrl: row.imageUrl ?? null,
        note: row.note ?? '',
        checked: row.checked ?? false,
        checkedAt: row.checkedAt ?? (row.checked ? nowIso() : null),
        store: row.store ?? null,
        purchasedAt: row.purchasedAt ?? null,
        price: row.price ?? null,
        position: index,
        deletedAt: null,
        currency: row.currency ?? null,
        createdBy: row.createdBy ?? LOCAL_USER.id,
        createdByName: row.createdByName ?? 'You',
        createdAt: nowIso(),
      })
    })
    return list
  }

  const clay = ['#f7ddd2', '#eab9a4']
  const sage = ['#e2ecd9', '#c2d8b9']
  const amber = ['#fbe9c6', '#f0cf92']

  make('Board games', 'Games night', '🎲', 'clay', 'USD', [
    {
      title: 'Catan',
      imageUrl: emojiArt('🎲', clay[0], clay[1]),
      note: 'Seafarers expansion if they have it',
    },
    {
      title: 'Ticket to Ride',
      checked: true,
      checkedAt: '2025-11-14T12:00:00.000Z',
      store: 'The Puzzle Shop',
      purchasedAt: '2025-11-14',
      price: 44.9,
    },
    {
      title: 'Wingspan',
      imageUrl: emojiArt('🦜', clay[0], clay[1]),
      note: 'The one with the pretty bird art',
      createdBy: 'demo-meital',
      createdByName: 'Meital Cohen',
    },
    {
      title: 'Azul',
      checked: true,
      checkedAt: '2025-11-02T12:00:00.000Z',
      store: 'Amazon',
      purchasedAt: '2025-11-02',
      price: 120,
      currency: 'ILS',
    },
    { title: 'Codenames', createdBy: 'demo-meital', createdByName: 'Meital Cohen' },
    { title: 'Dixit', note: 'Ask Meital which edition' },
  ])

  make('Weekly groceries', 'Kitchen', '🛒', 'sage', 'USD', [
    { title: 'Sourdough bread', checked: true, store: 'Corner bakery', purchasedAt: '2025-12-02', price: 6 },
    { title: 'Oat milk', imageUrl: emojiArt('🥛', sage[0], sage[1]) },
    { title: 'Olive oil', note: 'The big tin, not the bottle' },
    { title: 'Cherry tomatoes', checked: true },
    { title: 'Coffee beans', checked: true, store: 'Roasters', price: 18 },
    { title: 'Dark chocolate', note: '70% and up' },
  ])

  make('Birthday for Noa', 'Presents', '🎁', 'amber', 'USD', [
    { title: 'Wrapping paper', checked: true, store: 'Paper & Co', purchasedAt: '2025-12-01', price: 4.5 },
    { title: 'Ceramic mug', imageUrl: emojiArt('☕', amber[0], amber[1]), note: 'Speckled glaze' },
    { title: 'Mystery novel', note: 'She loves the slow-burn ones' },
  ])

  writeDB(db)
  return db
}

function findList(db: LocalDB, id: string): ShoppingList {
  const list = db.lists.find((l) => l.id === id)
  if (!list) throw new Error('That list no longer exists.')
  return list
}

function sortItems(items: Item[]): Item[] {
  return [...items].sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt))
}

export const localBackend: Backend = {
  mode: 'local',

  async currentUser() {
    return { ...LOCAL_USER, name: profileName(readDB()) }
  },
  onAuthStateChange() {
    return () => {}
  },
  async signIn() {
    throw new Error('Sign-in is only available when the app is connected to Supabase.')
  },
  async signUp(): Promise<SignUpResult> {
    throw new Error('Sign-up is only available when the app is connected to Supabase.')
  },
  async signInWithProvider(): Promise<void> {
    throw new Error('Social sign-in is only available when the app is connected to Supabase.')
  },
  async signOut() {},
  async updateProfileName(name: string) {
    const db = readDB()
    db.profile = { name: name.trim() }
    writeDB(db)
  },

  async listSummaries(): Promise<ListSummary[]> {
    const db = readDB()
    const rank = new Map((db.listOrder ?? []).map((id, index) => [id, index]))
    return [...db.lists]
      .sort((a, b) => {
        const ra = rank.get(a.id)
        const rb = rank.get(b.id)
        if (ra !== undefined && rb !== undefined) return ra - rb
        // Lists that have never been placed (new ones) sit on top.
        if (ra !== undefined) return 1
        if (rb !== undefined) return -1
        return b.updatedAt.localeCompare(a.updatedAt)
      })
      .map((list) => {
        const items = sortItems(db.items.filter((i) => i.listId === list.id && !i.deletedAt))
        return {
          ...list,
          itemCount: items.length,
          checkedCount: items.filter((i) => i.checked).length,
          coverImages: items.map((i) => i.imageUrl).filter((x): x is string => Boolean(x)).slice(0, 4),
        }
      })
  },

  async loadList(scope: Scope): Promise<LoadedList | null> {
    if (scope.kind !== 'own') return null
    const db = readDB()
    const list = db.lists.find((l) => l.id === scope.listId)
    if (!list) return null
    return {
      list,
      items: sortItems(db.items.filter((i) => i.listId === list.id && !isPurgeable(i.deletedAt ?? null))),
    }
  },

  async setListOrder(orderedIds: string[]): Promise<void> {
    const db = readDB()
    // Keep any lists that are not on screen (archived ones) after the visible order.
    const hidden = (db.listOrder ?? []).filter((id) => !orderedIds.includes(id))
    db.listOrder = [...orderedIds, ...hidden]
    writeDB(db)
  },

  async createList(input: NewListInput): Promise<ShoppingList> {
    const db = readDB()
    const list: ShoppingList = {
      id: uid(),
      ...input,
      ownerId: LOCAL_USER.id,
      ownerName: profileName(db),
      role: 'owner',
      archivedAt: null,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    db.lists.unshift(list)
    writeDB(db)
    return list
  },

  async updateList(scope: Scope, patch: ListPatch): Promise<void> {
    if (scope.kind !== 'own') return
    const db = readDB()
    const list = findList(db, scope.listId)
    Object.assign(list, patch, { updatedAt: nowIso() })
    writeDB(db)
  },

  async deleteList(listId: string): Promise<void> {
    const db = readDB()
    const list = db.lists.find((l) => l.id === listId)
    // A list someone else shared with you is not yours to delete.
    if (list && (list.role !== 'owner' || list.ownerId !== LOCAL_USER.id)) {
      throw new Error('Only the owner can delete this list. You can remove it from your lists instead.')
    }
    db.lists = db.lists.filter((l) => l.id !== listId)
    db.items = db.items.filter((i) => i.listId !== listId)
    db.members = (db.members ?? []).filter((m) => m.listId !== listId)
    db.listOrder = (db.listOrder ?? []).filter((id) => id !== listId)
    writeDB(db)
  },

  async leaveList(listId: string): Promise<void> {
    const db = readDB()
    const list = db.lists.find((l) => l.id === listId)
    if (!list) throw new Error('That list no longer exists.')
    if (list.role === 'owner' || list.ownerId === LOCAL_USER.id) {
      throw new Error('You own this list — delete it instead of removing yourself.')
    }
    // Demo stand-in for deleting your own membership row: the list lives with
    // its owner, so it simply leaves this browser's collection.
    db.lists = db.lists.filter((l) => l.id !== listId)
    db.items = db.items.filter((i) => i.listId !== listId)
    db.members = (db.members ?? []).filter((m) => m.listId !== listId)
    db.listOrder = (db.listOrder ?? []).filter((id) => id !== listId)
    writeDB(db)
  },

  async addItem(scope: Scope, input: NewItem): Promise<Item> {
    if (scope.kind !== 'own') throw new Error('Read-only list.')
    const db = readDB()
    findList(db, scope.listId)
    const title = input.title.trim()
    const clash = db.items.find(
      (i) =>
        i.listId === scope.listId &&
        !i.deletedAt &&
        i.title.trim().toLowerCase() === title.toLowerCase(),
    )
    if (clash) throw new Error(`“${clash.title}” is already on this list.`)
    const items = db.items.filter((i) => i.listId === scope.listId)
    const item: Item = {
      id: uid(),
      listId: scope.listId,
      title,
      imageUrl: input.imageUrl ?? null,
      note: input.note ?? '',
      checked: input.checked ?? false,
      checkedAt: input.checkedAt ?? (input.checked ? nowIso() : null),
      store: input.store ?? null,
      purchasedAt: input.purchasedAt ?? null,
      price: input.price ?? null,
      currency: input.currency ?? null,
      position: items.length ? Math.max(...items.map((i) => i.position)) + 1 : 0,
      deletedAt: null,
      createdBy: LOCAL_USER.id,
      createdByName: profileName(db),
      createdAt: nowIso(),
    }
    db.items.push(item)
    findList(db, scope.listId).updatedAt = nowIso()
    writeDB(db)
    return item
  },

  async updateItem(scope: Scope, itemId: string, patch: ItemPatch): Promise<void> {
    if (scope.kind !== 'own') return
    const db = readDB()
    const item = db.items.find((i) => i.id === itemId && i.listId === scope.listId)
    if (!item) return
    if (patch.title !== undefined) {
      const next = patch.title.trim()
      const clash = db.items.find(
        (i) =>
          i.listId === scope.listId &&
          i.id !== itemId &&
          !i.deletedAt &&
          i.title.trim().toLowerCase() === next.toLowerCase(),
      )
      if (clash) throw new Error(`“${clash.title}” is already on this list.`)
      patch = { ...patch, title: next }
    }
    Object.assign(item, patch)
    findList(db, scope.listId).updatedAt = nowIso()
    writeDB(db)
  },

  async deleteItem(scope: Scope, itemId: string): Promise<void> {
    if (scope.kind !== 'own') return
    const db = readDB()
    db.items = db.items.filter((i) => !(i.id === itemId && i.listId === scope.listId))
    writeDB(db)
  },

  async reorderItems(scope: Scope, orderedIds: string[]): Promise<void> {
    if (scope.kind !== 'own') return
    const db = readDB()
    orderedIds.forEach((id, index) => {
      const item = db.items.find((i) => i.id === id && i.listId === scope.listId)
      if (item) item.position = index
    })
    writeDB(db)
  },

  async listMembers(listId: string): Promise<Member[]> {
    return (readDB().members ?? [])
      .filter((member) => member.listId === listId)
      .map((member) => ({ email: member.email, role: member.role, name: null, userId: null }))
  },
  async addMember(listId: string, email: string, role: Member['role']): Promise<void> {
    const clean = email.trim().toLowerCase()
    const db = readDB()
    findList(db, listId)
    if (clean === LOCAL_USER.email) throw new Error('You already own this list.')
    const members = db.members ?? []
    const existing = members.find((member) => member.listId === listId && member.email === clean)
    if (existing) {
      existing.role = role
    } else {
      members.push({ listId, email: clean, role })
    }
    db.members = members
    writeDB(db)
  },
  async updateMemberRole(listId: string, email: string, role: Member['role']): Promise<void> {
    const clean = email.trim().toLowerCase()
    const db = readDB()
    const member = (db.members ?? []).find((entry) => entry.listId === listId && entry.email === clean)
    if (!member) throw new Error('That person is no longer on this list.')
    member.role = role
    writeDB(db)
  },
  async removeMember(listId: string, email: string): Promise<void> {
    const clean = email.trim().toLowerCase()
    const db = readDB()
    db.members = (db.members ?? []).filter(
      (member) => !(member.listId === listId && member.email === clean),
    )
    writeDB(db)
  },
  async getShareLink(): Promise<ShareLink | null> {
    return null
  },
  async setShareLink(): Promise<ShareLink | null> {
    throw new Error('Share links need the cloud version.')
  },
  async rotateShareLink(): Promise<ShareLink> {
    throw new Error('Share links need the cloud version.')
  },

  async uploadImage(file: File): Promise<string> {
    return blobToDataUrl(await compressImage(file))
  },

  subscribeItems(_listId: string, onChange: () => void) {
    const handler = () => onChange()
    window.addEventListener('nexli:local-change', handler)
    window.addEventListener('storage', handler)
    return () => {
      window.removeEventListener('nexli:local-change', handler)
      window.removeEventListener('storage', handler)
    }
  },

  async importList(list: ShoppingList, items: Item[]): Promise<ShoppingList> {
    const db = readDB()
    const copy: ShoppingList = {
      ...list,
      id: uid(),
      ownerId: LOCAL_USER.id,
      ownerName: profileName(db),
      role: 'owner',
      archivedAt: null,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    db.lists.unshift(copy)
    items.forEach((item, index) => {
      db.items.push({
        ...item,
        id: uid(),
        listId: copy.id,
        position: index,
        deletedAt: null,
        createdBy: LOCAL_USER.id,
        createdByName: profileName(db),
      })
    })
    writeDB(db)
    return copy
  },
}
