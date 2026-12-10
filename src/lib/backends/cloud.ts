import type { Backend, NewListInput, SignUpResult } from '../backend'
import { compressImage } from '../image'
import { supabase } from '../supabase'
import type {
  AppUser,
  OAuthProvider,
  Item,
  ItemPatch,
  ListPatch,
  ListSummary,
  LoadedList,
  Member,
  NewItem,
  Role,
  Scope,
  ShareLink,
  ShoppingList,
} from '../types'
import { clearShareSession, getShareSession, setShareSession } from '../share-session'
import { isPurgeable, uid } from '../utils'

function sb() {
  if (!supabase) throw new Error('Supabase is not configured.')
  return supabase
}

/** Providers use different keys for the display name. */
function profileNameOf(metadata: Record<string, unknown> | undefined | null): string | null {
  if (!metadata) return null
  const candidate = metadata.name ?? metadata.full_name ?? metadata.preferred_username
  return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : null
}

interface SharePayload {
  role: Role
  list: ShoppingList
  items: Item[]
  session?: string
}

const shareReads = new Map<string, Promise<SharePayload | null>>()

function shareSession(token: string): string {
  const session = getShareSession(token)
  if (!session) throw new Error('This link has already been used — ask the owner for a new one.')
  return session
}

/**
 * One-time links are redeemed for a session key. Reloading the page (or a
 * second tab) uses that session, so the opener keeps access while the link
 * itself stays spent.
 */
async function readShare(token: string): Promise<SharePayload | null> {
  const existing = getShareSession(token)
  if (existing) {
    const { data, error } = await sb().rpc('share_read_session', { p_session: existing })
    if (error) fail('Could not open that shared list', error)
    if (!data) {
      clearShareSession(token)
      return null
    }
    return data as SharePayload
  }

  // React StrictMode and quick reloads can fire two reads at once; only one
  // may redeem the link.
  let pending = shareReads.get(token)
  if (!pending) {
    pending = (async () => {
      const { data, error } = await sb().rpc('share_read', { p_token: token })
      if (error) {
        const message = String(error.message ?? '')
        throw new Error(
          message.includes('already been opened')
            ? 'This one-time link has already been used.'
            : message || 'Could not open that shared list.',
        )
      }
      const payload = data as SharePayload | null
      if (payload?.session) setShareSession(token, payload.session)
      return payload
    })()
    shareReads.set(token, pending)
    void pending.finally(() => shareReads.delete(token)).catch(() => {})
  }
  return pending
}

function fail(message: string, error: unknown): never {
  const detail =
    error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : ''
  throw new Error(detail ? `${message} (${detail})` : message)
}

interface ListRow {
  id: string
  owner_id: string
  title: string
  subject: string | null
  emoji: string | null
  color: string | null
  currency: string | null
  archived_at: string | null
  owner_name: string | null
  created_at: string
  updated_at: string
  items?: ItemRow[]
}

interface ItemRow {
  id: string
  list_id: string
  title: string
  image_url: string | null
  note: string | null
  checked: boolean
  checked_at: string | null
  store: string | null
  purchased_at: string | null
  price: number | string | null
  currency: string | null
  position: number
  deleted_at: string | null
  created_by: string | null
  created_by_name: string | null
  created_at: string
}

function mapList(row: ListRow, role: Role): ShoppingList {
  return {
    id: row.id,
    title: row.title,
    subject: row.subject ?? '',
    emoji: row.emoji ?? '🛒',
    color: (row.color ?? 'clay') as ShoppingList['color'],
    currency: row.currency ?? 'USD',
    ownerId: row.owner_id,
    ownerName: row.owner_name ?? null,
    role,
    archivedAt: row.archived_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapItem(row: ItemRow): Item {
  return {
    id: row.id,
    listId: row.list_id,
    title: row.title,
    imageUrl: row.image_url,
    note: row.note ?? '',
    checked: row.checked,
    checkedAt: row.checked_at ?? null,
    store: row.store,
    purchasedAt: row.purchased_at,
    price: row.price === null || row.price === undefined ? null : Number(row.price),
    currency: row.currency ?? null,
    position: row.position,
    deletedAt: row.deleted_at ?? null,
    createdBy: row.created_by ?? null,
    createdByName: row.created_by_name ?? null,
    createdAt: row.created_at,
  }
}

function itemPatchToRow(patch: ItemPatch): Record<string, unknown> {
  const row: Record<string, unknown> = {}
  if (patch.title !== undefined) row.title = patch.title
  if (patch.imageUrl !== undefined) row.image_url = patch.imageUrl
  if (patch.note !== undefined) row.note = patch.note
  if (patch.checked !== undefined) row.checked = patch.checked
  if (patch.checkedAt !== undefined) row.checked_at = patch.checkedAt
  if (patch.store !== undefined) row.store = patch.store
  if (patch.purchasedAt !== undefined) row.purchased_at = patch.purchasedAt
  if (patch.price !== undefined) row.price = patch.price
  if (patch.currency !== undefined) row.currency = patch.currency
  if (patch.deletedAt !== undefined) row.deleted_at = patch.deletedAt
  return row
}

function listPatchToRow(patch: ListPatch): Record<string, unknown> {
  const row: Record<string, unknown> = {}
  if (patch.title !== undefined) row.title = patch.title
  if (patch.subject !== undefined) row.subject = patch.subject
  if (patch.emoji !== undefined) row.emoji = patch.emoji
  if (patch.color !== undefined) row.color = patch.color
  if (patch.currency !== undefined) row.currency = patch.currency
  if (patch.archivedAt !== undefined) row.archived_at = patch.archivedAt
  return row
}

async function currentRole(listId: string, ownerId: string, email: string | undefined): Promise<Role> {
  if (!email) return ownerId ? 'viewer' : 'owner'
  const { data } = await sb().from('list_members').select('role').eq('list_id', listId).eq('email', email).maybeSingle()
  if (data?.role === 'editor') return 'editor'
  if (data?.role === 'viewer') return 'viewer'
  return 'viewer'
}

export const cloudBackend: Backend = {
  mode: 'cloud',

  async currentUser(): Promise<AppUser | null> {
    const { data } = await sb().auth.getSession()
    const user = data.session?.user
    return user
      ? { id: user.id, email: user.email ?? '', name: profileNameOf(user.user_metadata) }
      : null
  },

  onAuthStateChange(cb) {
    const { data } = sb().auth.onAuthStateChange((_event, session) => {
      const user = session?.user
      cb(user ? { id: user.id, email: user.email ?? '', name: profileNameOf(user.user_metadata) } : null)
    })
    return () => data.subscription.unsubscribe()
  },

  async signIn(email, password) {
    const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password })
    if (error) fail('Could not sign you in', error)
  },

  async signInWithProvider(provider: OAuthProvider): Promise<void> {
    const { error } = await sb().auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}${window.location.pathname}` },
    })
    if (error) fail('Could not start that sign-in', error)
  },

  async signUp(email, password, name): Promise<SignUpResult> {
    const { data, error } = await sb().auth.signUp({
      email: email.trim(),
      password,
      options: { data: { name: name.trim() } },
    })
    if (error) fail('Could not create your account', error)
    return { needsConfirmation: !data.session }
  },

  async signOut() {
    await sb().auth.signOut()
  },

  async updateProfileName(name: string) {
    const { error } = await sb().auth.updateUser({ data: { name: name.trim() } })
    if (error) fail('Could not save your name', error)
  },

  async listSummaries(): Promise<ListSummary[]> {
    const user = await cloudBackend.currentUser()
    if (!user) return []
    const [listsResult, membersResult, orderResult] = await Promise.all([
      sb()
        .from('lists')
        .select('*, items(id, checked, image_url, position, deleted_at)')
        .order('updated_at', { ascending: false }),
      sb().from('list_members').select('list_id, role').eq('email', user.email.toLowerCase()),
      // Missing before the ordering migration: fall back to "recently updated".
      sb().from('list_order').select('list_id, position'),
    ])
    if (listsResult.error) fail('Could not load your lists', listsResult.error)
    const lists = listsResult.data
    const members = membersResult.data
    const order = orderResult.error ? [] : (orderResult.data ?? [])

    const memberRoles = new Map<string, Role>()
    for (const m of members ?? []) memberRoles.set(m.list_id as string, m.role as Role)

    const rank = new Map<string, number>()
    for (const row of order) rank.set(row.list_id as string, row.position as number)

    const sorted = [...((lists ?? []) as ListRow[])].sort((a, b) => {
      const ra = rank.get(a.id)
      const rb = rank.get(b.id)
      if (ra !== undefined && rb !== undefined) return ra - rb
      if (ra !== undefined) return 1
      if (rb !== undefined) return -1
      return b.updated_at.localeCompare(a.updated_at)
    })

    return sorted.map((row) => {
      const role: Role = row.owner_id === user.id ? 'owner' : (memberRoles.get(row.id) ?? 'viewer')
      const items = [...(row.items ?? [])]
        .filter((item) => !item.deleted_at)
        .sort((a, b) => a.position - b.position)
      return {
        ...mapList(row, role),
        itemCount: items.length,
        checkedCount: items.filter((i) => i.checked).length,
        coverImages: items.map((i) => i.image_url).filter((x): x is string => Boolean(x)).slice(0, 4),
      }
    })
  },

  async loadList(scope: Scope): Promise<LoadedList | null> {
    if (scope.kind === 'share') {
      const payload = await readShare(scope.token)
      if (!payload?.list) return null
      return {
        list: { ...payload.list, role: payload.role },
        items: [...(payload.items ?? [])].sort((a, b) => a.position - b.position),
      }
    }

    const user = await cloudBackend.currentUser()
    if (!user) return null
    const { data, error } = await sb().from('lists').select('*').eq('id', scope.listId).maybeSingle()
    if (error) fail('Could not open that list', error)
    if (!data) return null
    const row = data as ListRow
    const role: Role = row.owner_id === user.id ? 'owner' : await currentRole(row.id, row.owner_id, user.email)

    const { data: items, error: itemsError } = await sb()
      .from('items')
      .select('*')
      .eq('list_id', scope.listId)
      .order('position', { ascending: true })
    if (itemsError) fail('Could not load the items', itemsError)

    return {
      list: mapList(row, role),
      items: ((items ?? []) as ItemRow[]).map(mapItem).filter((item) => !isPurgeable(item.deletedAt)),
    }
  },

  async setListOrder(orderedIds: string[]): Promise<void> {
    const user = await cloudBackend.currentUser()
    if (!user || orderedIds.length === 0) return
    const rows = orderedIds.map((listId, position) => ({
      user_id: user.id,
      list_id: listId,
      position,
    }))
    const { error } = await sb().from('list_order').upsert(rows, { onConflict: 'user_id,list_id' })
    if (error) fail('Could not save the list order', error)
  },

  async createList(input: NewListInput): Promise<ShoppingList> {
    const user = await cloudBackend.currentUser()
    if (!user) throw new Error('Please sign in first.')
    const { data, error } = await sb()
      .from('lists')
      .insert({
        owner_id: user.id,
        title: input.title,
        subject: input.subject,
        emoji: input.emoji,
        color: input.color,
        currency: input.currency,
      })
      .select('*')
      .single()
    if (error) fail('Could not create that list', error)
    return mapList(data as ListRow, 'owner')
  },

  async updateList(scope: Scope, patch: ListPatch): Promise<void> {
    if (scope.kind === 'share') {
      const { error } = await sb().rpc('share_list_update', {
        p_session: shareSession(scope.token),
        p_patch: listPatchToRow(patch),
      })
      if (error) fail('Could not update the list', error)
      return
    }
    const { error } = await sb().from('lists').update(listPatchToRow(patch)).eq('id', scope.listId)
    if (error) fail('Could not update the list', error)
  },

  async deleteList(listId: string): Promise<void> {
    const user = await cloudBackend.currentUser()
    if (!user) throw new Error('Please sign in first.')
    const { data, error } = await sb().from('lists').select('owner_id').eq('id', listId).maybeSingle()
    if (error) fail('Could not delete that list', error)
    if (!data) throw new Error('That list no longer exists.')
    if ((data.owner_id as string) !== user.id) {
      throw new Error('Only the owner can delete this list. You can remove it from your lists instead.')
    }
    // The delete policy is owner-only too, so a shared list can never vanish.
    const { error: deleteError } = await sb().from('lists').delete().eq('id', listId)
    if (deleteError) fail('Could not delete that list', deleteError)
  },

  async leaveList(listId: string): Promise<void> {
    const user = await cloudBackend.currentUser()
    if (!user) throw new Error('Please sign in first.')
    // SECURITY DEFINER: it only deletes the caller's own membership row.
    const { error } = await sb().rpc('leave_list', { p_list: listId })
    if (error) {
      // Projects connected before this feature need the updated schema.
      if (String(error.message ?? '').includes('leave_list')) {
        throw new Error(
          'Leaving a list is not set up in the database yet — run supabase/schema.sql in Supabase, then try again.',
        )
      }
      fail('Could not remove this list from your lists', error)
    }
  },

  async addItem(scope: Scope, input: NewItem): Promise<Item> {
    if (scope.kind === 'share') {
      const { data, error } = await sb().rpc('share_item_add', {
        p_session: shareSession(scope.token),
        p_item: {
          title: input.title.trim(),
          image_url: input.imageUrl ?? null,
          note: input.note ?? '',
          checked: input.checked ?? false,
          checked_at: input.checkedAt ?? (input.checked ? new Date().toISOString() : null),
          store: input.store ?? null,
          purchased_at: input.purchasedAt ?? null,
          price: input.price ?? null,
          currency: input.currency ?? null,
        },
      })
      if (error) fail('Could not add that item', error)
      return mapItem(data as ItemRow)
    }

    const { data: last } = await sb()
      .from('items')
      .select('position')
      .eq('list_id', scope.listId)
      .order('position', { ascending: false })
      .limit(1)
      .maybeSingle()
    const position = last?.position === undefined ? 0 : Number(last.position) + 1

    const { data, error } = await sb()
      .from('items')
      .insert({
        list_id: scope.listId,
        title: input.title.trim(),
        image_url: input.imageUrl ?? null,
        note: input.note ?? '',
        checked: input.checked ?? false,
        checked_at: input.checkedAt ?? (input.checked ? new Date().toISOString() : null),
        store: input.store ?? null,
        purchased_at: input.purchasedAt ?? null,
        price: input.price ?? null,
        currency: input.currency ?? null,
        position,
      })
      .select('*')
      .single()
    if (error) fail('Could not add that item', error)
    return mapItem(data as ItemRow)
  },

  async updateItem(scope: Scope, itemId: string, patch: ItemPatch): Promise<void> {
    if (scope.kind === 'share') {
      const { error } = await sb().rpc('share_item_update', {
        p_session: shareSession(scope.token),
        p_item_id: itemId,
        p_patch: itemPatchToRow(patch),
      })
      if (error) fail('Could not save that item', error)
      return
    }
    const { error } = await sb().from('items').update(itemPatchToRow(patch)).eq('id', itemId)
    if (error) fail('Could not save that item', error)
  },

  async deleteItem(scope: Scope, itemId: string): Promise<void> {
    if (scope.kind === 'share') {
      const { error } = await sb().rpc('share_item_delete', {
        p_session: shareSession(scope.token),
        p_item_id: itemId,
      })
      if (error) fail('Could not remove that item', error)
      return
    }
    const { error } = await sb().from('items').delete().eq('id', itemId)
    if (error) fail('Could not remove that item', error)
  },

  async reorderItems(scope: Scope, orderedIds: string[]): Promise<void> {
    if (scope.kind === 'share') {
      const { error } = await sb().rpc('share_reorder', {
        p_session: shareSession(scope.token),
        p_ids: orderedIds,
      })
      if (error) fail('Could not reorder the items', error)
      return
    }
    const results = await Promise.all(
      orderedIds.map((id, index) => sb().from('items').update({ position: index }).eq('id', id)),
    )
    const bad = results.find((r) => r.error)
    if (bad?.error) fail('Could not reorder the items', bad.error)
  },

  async listMembers(listId: string): Promise<Member[]> {
    const { data, error } = await sb()
      .from('list_members')
      .select('email, role, user_id')
      .eq('list_id', listId)
      .order('created_at', { ascending: true })
    if (error) fail('Could not load the people on this list', error)
    return (data ?? []).map((row) => ({
      email: row.email as string,
      role: row.role as Member['role'],
      name: null,
      userId: (row.user_id as string | null) ?? null,
    }))
  },

  async addMember(listId, email, role) {
    const clean = email.trim().toLowerCase()
    const { error } = await sb()
      .from('list_members')
      .upsert({ list_id: listId, email: clean, role }, { onConflict: 'list_id,email' })
    if (error) fail('Could not invite that email', error)
  },

  async updateMemberRole(listId, email, role) {
    const { data, error } = await sb()
      .from('list_members')
      .update({ role })
      .eq('list_id', listId)
      .eq('email', email.trim().toLowerCase())
      .select('email')
    if (error) fail('Could not change their access', error)
    if (!data?.length) throw new Error('That person is no longer on this list.')
  },

  async removeMember(listId, email) {
    const { data, error } = await sb()
      .from('list_members')
      .delete()
      .eq('list_id', listId)
      .eq('email', email.trim().toLowerCase())
      .select('email')
    if (error) fail('Could not remove them', error)
    if (!data?.length) throw new Error('They had already lost access.')
  },

  async getShareLink(listId: string): Promise<ShareLink | null> {
    const { data, error } = await sb()
      .from('share_links')
      .select('token, role, used_at')
      .eq('list_id', listId)
      .maybeSingle()
    if (error) return null
    return data
      ? {
          token: data.token as string,
          role: data.role as ShareLink['role'],
          usedAt: (data.used_at as string | null) ?? null,
        }
      : null
  },

  async setShareLink(listId, role, enabled) {
    if (!enabled) {
      const { error } = await sb().from('share_links').delete().eq('list_id', listId)
      if (error) fail('Could not turn off the link', error)
      return null
    }
    const { data, error } = await sb()
      .from('share_links')
      .upsert({ list_id: listId, role }, { onConflict: 'list_id' })
      .select('token, role, used_at')
      .single()
    if (error) fail('Could not create the link', error)
    return {
      token: data.token as string,
      role: data.role as ShareLink['role'],
      usedAt: (data.used_at as string | null) ?? null,
    }
  },

  async rotateShareLink(listId: string, role: ShareLink['role']): Promise<ShareLink> {
    const { error: deleteError } = await sb().from('share_links').delete().eq('list_id', listId)
    if (deleteError) fail('Could not replace the link', deleteError)
    const { data, error } = await sb()
      .from('share_links')
      .insert({ list_id: listId, role })
      .select('token, role, used_at')
      .single()
    if (error) fail('Could not create a new link', error)
    return {
      token: data.token as string,
      role: data.role as ShareLink['role'],
      usedAt: (data.used_at as string | null) ?? null,
    }
  },

  async uploadImage(file: File): Promise<string> {
    const user = await cloudBackend.currentUser()
    if (!user) throw new Error('Please sign in first.')
    const blob = await compressImage(file)
    const path = `${user.id}/${uid()}.jpg`
    const { error } = await sb()
      .storage.from('item-images')
      .upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false })
    if (error) fail('Could not upload that photo', error)
    const { data } = sb().storage.from('item-images').getPublicUrl(path)
    return data.publicUrl
  },

  subscribeItems(listId: string, onChange: () => void) {
    const channel = sb()
      .channel(`items-${listId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'items', filter: `list_id=eq.${listId}` },
        () => onChange(),
      )
      .subscribe()
    return () => {
      void sb().removeChannel(channel)
    }
  },

  async importList(list, items): Promise<ShoppingList> {
    const created = await cloudBackend.createList({
      title: list.title,
      subject: list.subject,
      emoji: list.emoji,
      color: list.color,
      currency: list.currency,
    })
    if (items.length) {
      const { error } = await sb().from('items').insert(
        items.map((item, index) => ({
          list_id: created.id,
          title: item.title,
          image_url: item.imageUrl,
          note: item.note,
          checked: item.checked,
          checked_at: item.checkedAt,
          store: item.store,
          purchased_at: item.purchasedAt,
          price: item.price,
          currency: item.currency,
          position: index,
        })),
      )
      if (error) fail('The list was created but its items could not be copied', error)
    }
    return created
  },
}
