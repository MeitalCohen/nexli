import type { Item, ListColor, ShoppingList } from './types'
import { uid } from './utils'

/**
 * A "portable copy" of a list, packed into a URL. This is what makes sharing work
 * without a backend: the recipient opens the link and sees a read-only snapshot,
 * and can import it as their own list.
 */
export interface SnapshotPayload {
  v: 1
  title: string
  subject: string
  emoji: string
  color: ListColor
  currency: string
  owner?: string
  items: Array<{
    t: string
    i?: string
    n?: string
    c?: boolean
    at?: string
    s?: string
    d?: string
    p?: number
    cur?: string
  }>
}

const IMAGE_BUDGET = 1800 // bytes of URL we allow one thumbnail to take

export function buildSnapshot(list: ShoppingList, items: Item[]): SnapshotPayload {
  return {
    v: 1,
    title: list.title,
    subject: list.subject,
    emoji: list.emoji,
    color: list.color,
    currency: list.currency,
    ...(list.ownerName ? { owner: list.ownerName } : {}),
    items: items.map((item) => {
      const out: SnapshotPayload['items'][number] = { t: item.title }
      if (item.imageUrl && item.imageUrl.length <= IMAGE_BUDGET) out.i = item.imageUrl
      if (item.note) out.n = item.note
      if (item.checked) out.c = true
      if (item.checkedAt) out.at = item.checkedAt
      if (item.store) out.s = item.store
      if (item.purchasedAt) out.d = item.purchasedAt
      if (item.price !== null) out.p = item.price
      if (item.currency) out.cur = item.currency
      return out
    }),
  }
}

export async function encodeSnapshot(payload: SnapshotPayload): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(payload))
  if (typeof CompressionStream !== 'undefined') {
    try {
      const compressed = await new Response(
        new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw')),
      ).arrayBuffer()
      return 'z' + toBase64Url(new Uint8Array(compressed))
    } catch {
      /* fall back to plain base64 */
    }
  }
  return 'p' + toBase64Url(bytes)
}

export async function decodeSnapshot(raw: string): Promise<SnapshotPayload | null> {
  try {
    const mode = raw[0]
    const bytes = fromBase64Url(raw.slice(1))
    let json: Uint8Array = bytes
    if (mode === 'z') {
      if (typeof DecompressionStream === 'undefined') return null
      const plain = await new Response(
        new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')),
      ).arrayBuffer()
      json = new Uint8Array(plain)
    } else if (mode !== 'p') {
      return null
    }
    const parsed = JSON.parse(new TextDecoder().decode(json)) as SnapshotPayload
    if (!parsed || parsed.v !== 1 || typeof parsed.title !== 'string') return null
    return parsed
  } catch {
    return null
  }
}

export function snapshotToItems(payload: SnapshotPayload, listId: string): Item[] {
  return payload.items.map((raw, index) => ({
    id: uid(),
    listId,
    title: raw.t,
    imageUrl: raw.i ?? null,
    note: raw.n ?? '',
    checked: Boolean(raw.c),
    checkedAt: raw.at ?? null,
    store: raw.s ?? null,
    purchasedAt: raw.d ?? null,
    price: raw.p ?? null,
    currency: raw.cur ?? null,
    position: index,
    deletedAt: null,
    createdBy: null,
    createdByName: null,
    createdAt: new Date().toISOString(),
  }))
}

export function snapshotUrl(payload: string): string {
  return `${window.location.origin}${window.location.pathname}#/p/${payload}`
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}
