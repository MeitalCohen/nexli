// @vitest-environment jsdom
import { localBackend } from '../src/lib/backends/local'
import type { Item, ShoppingList } from '../src/lib/types'
import { beforeEach, describe, expect, it } from 'vitest'

const KEY = 'nexli.local.v1'
const OWN = { kind: 'own' as const, listId: '' }

interface StoredDB {
  lists: ShoppingList[]
  items: Item[]
  members?: Array<{ listId: string; email: string; role: 'viewer' | 'editor' }>
  profile?: { name: string }
  listOrder?: string[]
}

function stored(): StoredDB {
  return JSON.parse(localStorage.getItem(KEY) ?? '{}') as StoredDB
}

function save(db: StoredDB) {
  localStorage.setItem(KEY, JSON.stringify(db))
}

beforeEach(() => {
  localStorage.clear()
})

describe('demo mode: seeded data', () => {
  it('starts with three lists and their items', async () => {
    const summaries = await localBackend.listSummaries()
    expect(summaries.map((list) => list.title).sort()).toEqual([
      'Birthday for Noa',
      'Board games',
      'Weekly groceries',
    ])
    const boardGames = summaries.find((list) => list.title === 'Board games')
    expect(boardGames).toBeDefined()
    if (!boardGames) return
    expect(boardGames.itemCount).toBe(6)
    expect(boardGames.checkedCount).toBe(2)
    expect(boardGames.coverImages).toHaveLength(2)

    const loaded = await localBackend.loadList({ ...OWN, listId: boardGames.id })
    expect(loaded?.items).toHaveLength(6)
    expect(loaded?.list.ownerName).toBe('You')
  })
})

describe('demo mode: lists and items', () => {
  it('creates a list and adds items with the right position', async () => {
    const list = await localBackend.createList({
      title: 'Camping',
      subject: 'Summer',
      emoji: '🏕️',
      color: 'sage',
      currency: 'ILS',
    })
    expect(list.role).toBe('owner')
    expect(list.ownerName).toBe('You')

    const scope = { ...OWN, listId: list.id }
    const first = await localBackend.addItem(scope, { title: '  Tent  ' })
    const second = await localBackend.addItem(scope, { title: 'Sleeping bag', note: 'Down' })
    expect(first.title).toBe('Tent')
    expect(first.position).toBe(0)
    expect(second.position).toBe(1)
    expect(first.createdByName).toBe('You')

    const loaded = await localBackend.loadList(scope)
    expect(loaded?.items.map((item) => item.title)).toEqual(['Tent', 'Sleeping bag'])
    expect((await localBackend.listSummaries()).find((entry) => entry.id === list.id)?.itemCount).toBe(2)
  })

  it('refuses a duplicate name, case-insensitively, and on rename', async () => {
    const list = await localBackend.createList({
      title: 'Games',
      subject: '',
      emoji: '🎲',
      color: 'clay',
      currency: 'USD',
    })
    const scope = { ...OWN, listId: list.id }
    await localBackend.addItem(scope, { title: 'Catan' })
    const azul = await localBackend.addItem(scope, { title: 'Azul' })

    await expect(localBackend.addItem(scope, { title: ' catan ' })).rejects.toThrow(
      'already on this list',
    )
    await expect(localBackend.updateItem(scope, azul.id, { title: 'CATAN' })).rejects.toThrow(
      'already on this list',
    )

    await localBackend.updateItem(scope, azul.id, { title: '  Azul: Stained Glass  ' })
    expect((await localBackend.loadList(scope))?.items.map((item) => item.title)).toContain(
      'Azul: Stained Glass',
    )
  })

  it('keeps a deleted item until its 30 days are over', async () => {
    const list = await localBackend.createList({
      title: 'Deleted',
      subject: '',
      emoji: '🗑️',
      color: 'ink',
      currency: 'USD',
    })
    const scope = { ...OWN, listId: list.id }
    const item = await localBackend.addItem(scope, { title: 'Old thing' })
    await localBackend.updateItem(scope, item.id, { deletedAt: new Date().toISOString() })

    const stillThere = await localBackend.loadList(scope)
    expect(stillThere?.items.find((entry) => entry.id === item.id)?.deletedAt).toBeTruthy()
    expect((await localBackend.listSummaries()).find((entry) => entry.id === list.id)?.itemCount).toBe(0)

    // 31 days later the next read purges it from storage as well.
    const db = stored()
    const saved = db.items.find((entry) => entry.id === item.id)
    if (saved) saved.deletedAt = new Date(Date.now() - 31 * 86_400_000).toISOString()
    save(db)

    expect((await localBackend.loadList(scope))?.items).toHaveLength(0)
    expect(stored().items.find((entry) => entry.id === item.id)).toBeUndefined()
  })

  it('saves an arrangement per browser and keeps unplaced lists at the top', async () => {
    const summaries = await localBackend.listSummaries()
    const reversed = [...summaries].reverse().map((list) => list.id)
    await localBackend.setListOrder(reversed)
    expect((await localBackend.listSummaries()).map((list) => list.id)).toEqual(reversed)

    const created = await localBackend.createList({
      title: 'Newest',
      subject: '',
      emoji: '✨',
      color: 'amber',
      currency: 'USD',
    })
    expect((await localBackend.listSummaries())[0].id).toBe(created.id)
  })

  it('archives and restores a list', async () => {
    const list = await localBackend.createList({
      title: 'Archive me',
      subject: '',
      emoji: '📦',
      color: 'ocean',
      currency: 'USD',
    })
    const archivedAt = new Date().toISOString()
    await localBackend.updateList({ ...OWN, listId: list.id }, { archivedAt })
    expect((await localBackend.loadList({ ...OWN, listId: list.id }))?.list.archivedAt).toBe(archivedAt)
    await localBackend.updateList({ ...OWN, listId: list.id }, { archivedAt: null })
    expect((await localBackend.loadList({ ...OWN, listId: list.id }))?.list.archivedAt).toBeNull()
  })
})

describe('demo mode: people and ownership', () => {
  it('invites by email, lower-cases it and updates a role instead of duplicating', async () => {
    const list = await localBackend.createList({
      title: 'Shared',
      subject: '',
      emoji: '🤝',
      color: 'plum',
      currency: 'USD',
    })
    await localBackend.addMember(list.id, 'MiXeD@Example.com', 'viewer')
    expect(await localBackend.listMembers(list.id)).toEqual([
      { email: 'mixed@example.com', role: 'viewer', name: null, userId: null },
    ])

    await localBackend.addMember(list.id, 'mixed@example.com', 'editor')
    const members = await localBackend.listMembers(list.id)
    expect(members).toHaveLength(1)
    expect(members[0].role).toBe('editor')

    await localBackend.updateMemberRole(list.id, 'MIXED@example.com', 'viewer')
    expect((await localBackend.listMembers(list.id))[0].role).toBe('viewer')

    await localBackend.removeMember(list.id, 'mixed@example.com')
    expect(await localBackend.listMembers(list.id)).toEqual([])

    await expect(localBackend.addMember(list.id, 'you@this-browser', 'viewer')).rejects.toThrow(
      'already own this list',
    )
  })

  it('never lets a member delete a list that was shared with them', async () => {
    const summaries = await localBackend.listSummaries()
    const db = stored()
    const shared: ShoppingList = {
      ...summaries[0],
      id: 'shared-list',
      title: 'Shared by Meital',
      ownerId: 'demo-meital',
      ownerName: 'Meital Cohen',
      role: 'editor',
    }
    db.lists.unshift(shared)
    save(db)

    await expect(localBackend.deleteList(shared.id)).rejects.toThrow('Only the owner can delete')
    expect((await localBackend.listSummaries()).map((list) => list.title)).toContain('Shared by Meital')

    await localBackend.leaveList(shared.id)
    const left = await localBackend.listSummaries()
    expect(left.map((list) => list.title)).not.toContain('Shared by Meital')
    expect(left.map((list) => list.title)).toContain('Board games')
  })

  it('does not let the owner leave their own list', async () => {
    const list = await localBackend.createList({
      title: 'Mine',
      subject: '',
      emoji: '🔒',
      color: 'clay',
      currency: 'USD',
    })
    await expect(localBackend.leaveList(list.id)).rejects.toThrow('You own this list')
    await localBackend.deleteList(list.id)
    expect(await localBackend.loadList({ ...OWN, listId: list.id })).toBeNull()
  })

  it('puts the profile name on new lists, items and copies', async () => {
    await localBackend.updateProfileName('Meital Cohen')
    expect((await localBackend.currentUser())?.name).toBe('Meital Cohen')

    const list = await localBackend.createList({
      title: 'Named',
      subject: '',
      emoji: '🧑',
      color: 'sage',
      currency: 'USD',
    })
    const scope = { ...OWN, listId: list.id }
    const item = await localBackend.addItem(scope, { title: 'By me' })
    expect(list.ownerName).toBe('Meital Cohen')
    expect(item.createdByName).toBe('Meital Cohen')

    const copy = await localBackend.importList(list, [item])
    expect(copy.id).not.toBe(list.id)
    expect(copy.role).toBe('owner')
    expect(copy.ownerName).toBe('Meital Cohen')
    const copied = await localBackend.loadList({ ...OWN, listId: copy.id })
    expect(copied?.items[0]).toMatchObject({
      title: 'By me',
      position: 0,
      createdByName: 'Meital Cohen',
      deletedAt: null,
    })
    expect(copied?.items[0].id).not.toBe(item.id)
  })
})
