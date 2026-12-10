import type { Item, ShoppingList } from '../src/lib/types'
import {
  buildSnapshot,
  decodeSnapshot,
  encodeSnapshot,
  snapshotToItems,
  type SnapshotPayload,
} from '../src/lib/snapshot'
import { describe, expect, it, vi, afterEach } from 'vitest'

const list: ShoppingList = {
  id: 'list-1',
  title: 'Board games',
  subject: 'Games night',
  emoji: '🎲',
  color: 'clay',
  currency: 'USD',
  ownerId: 'user-1',
  ownerName: 'Nimrod Vein',
  role: 'owner',
  archivedAt: null,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-02T00:00:00.000Z',
}

function item(partial: Partial<Item> & { title: string }): Item {
  return {
    ...partial,
    id: partial.id ?? partial.title,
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
    createdBy: partial.createdBy ?? null,
    createdByName: partial.createdByName ?? null,
    createdAt: partial.createdAt ?? '2025-01-01T00:00:00.000Z',
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('buildSnapshot', () => {
  it('keeps the list identity and packs items into short keys', () => {
    const snapshot = buildSnapshot(list, [
      item({ title: 'Catan', note: 'Seafarers', price: 0, currency: 'ILS', checked: true, checkedAt: '2025-11-14T12:00:00.000Z' }),
      item({ title: 'Azul' }),
    ])
    expect(snapshot).toMatchObject({
      v: 1,
      title: 'Board games',
      subject: 'Games night',
      emoji: '🎲',
      color: 'clay',
      currency: 'USD',
      owner: 'Nimrod Vein',
    })
    expect(snapshot.items[0]).toMatchObject({
      t: 'Catan',
      n: 'Seafarers',
      c: true,
      at: '2025-11-14T12:00:00.000Z',
      p: 0,
      cur: 'ILS',
    })
    expect(snapshot.items[1]).toEqual({ t: 'Azul' })
  })

  it('drops thumbnails that would make the URL enormous', () => {
    const snapshot = buildSnapshot(list, [
      item({ title: 'tiny', imageUrl: 'data:image/png;base64,AAAA' }),
      item({ title: 'huge', imageUrl: `data:image/png;base64,${'A'.repeat(1801)}` }),
    ])
    expect(snapshot.items[0].i).toBe('data:image/png;base64,AAAA')
    expect(snapshot.items[1].i).toBeUndefined()
  })

  it('omits an absent owner', () => {
    const snapshot = buildSnapshot({ ...list, ownerName: null }, [])
    expect(snapshot.owner).toBeUndefined()
    expect(snapshot.items).toEqual([])
  })
})

describe('encode/decode', () => {
  const payload: SnapshotPayload = {
    v: 1,
    title: 'Board games',
    subject: 'Games night',
    emoji: '🎲',
    color: 'clay',
    currency: 'USD',
    items: [{ t: 'Catan', p: 44.9, cur: 'ILS', c: true }],
  }

  it('round-trips through a compressed URL payload', async () => {
    const encoded = await encodeSnapshot(payload)
    expect(encoded[0]).toBe('z')
    expect(encoded).toMatch(/^z[A-Za-z0-9_-]+$/)
    await expect(decodeSnapshot(encoded)).resolves.toEqual(payload)
  })

  it('falls back to plain base64 when compression is unavailable', async () => {
    vi.stubGlobal('CompressionStream', undefined)
    const encoded = await encodeSnapshot(payload)
    expect(encoded[0]).toBe('p')
    await expect(decodeSnapshot(encoded)).resolves.toEqual(payload)
  })

  it('refuses payloads it cannot trust', async () => {
    await expect(decodeSnapshot('')).resolves.toBeNull()
    await expect(decodeSnapshot('xABCD')).resolves.toBeNull()
    await expect(decodeSnapshot('pnot-base64!!')).resolves.toBeNull()
    const wrongVersion = await encodeSnapshot({ ...payload, v: 2 as 1 })
    await expect(decodeSnapshot(wrongVersion)).resolves.toBeNull()
  })
})

describe('snapshotToItems', () => {
  it('turns a snapshot into fresh items for a new list', () => {
    const payload: SnapshotPayload = {
      v: 1,
      title: 'Board games',
      subject: '',
      emoji: '🎲',
      color: 'clay',
      currency: 'USD',
      items: [
        { t: 'Catan', i: 'https://example.com/catan.jpg', n: 'Seafarers', c: true, at: '2025-11-14T12:00:00.000Z', s: 'Shop', d: '2025-11-14', p: 44.9, cur: 'ILS' },
        { t: 'Azul' },
      ],
    }
    const items = snapshotToItems(payload, 'new-list')
    expect(items).toHaveLength(2)
    expect(items[0]).toMatchObject({
      listId: 'new-list',
      title: 'Catan',
      imageUrl: 'https://example.com/catan.jpg',
      note: 'Seafarers',
      checked: true,
      checkedAt: '2025-11-14T12:00:00.000Z',
      store: 'Shop',
      purchasedAt: '2025-11-14',
      price: 44.9,
      currency: 'ILS',
      position: 0,
      deletedAt: null,
    })
    expect(items[1]).toMatchObject({ title: 'Azul', position: 1, checked: false, price: null })
    expect(items[0].id).not.toBe(items[1].id)
  })
})
