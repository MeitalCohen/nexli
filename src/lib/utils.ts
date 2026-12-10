import type { Contributor, Item, ListColor } from './types'

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ')
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36)
}

export function nowIso(): string {
  return new Date().toISOString()
}

/** Prices are stored as plain numbers; display keeps the list's currency. */
export function formatPrice(price: number | null | undefined, currency: string): string {
  if (price === null || price === undefined || Number.isNaN(price)) return ''
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: price % 1 === 0 ? 0 : 2,
    }).format(price)
  } catch {
    return `${currency} ${price}`
  }
}

/** `2024-05-03` → local `3 May 2024`; never shifts a day because of time zones. */
export function currencySymbol(currency: string): string {
  try {
    const parts = new Intl.NumberFormat(undefined, { style: 'currency', currency }).formatToParts(0)
    return parts.find((part) => part.type === 'currency')?.value ?? currency
  } catch {
    return currency
  }
}

/** Split what was spent into one sum per currency (prices are stored per item). */
export function spentByCurrency(
  items: Item[],
  fallbackCurrency: string,
): Array<{ currency: string; amount: number }> {
  const totals = new Map<string, number>()
  for (const item of items) {
    if (!item.checked || item.price === null) continue
    const currency = item.currency || fallbackCurrency
    totals.set(currency, (totals.get(currency) ?? 0) + item.price)
  }
  return [...totals.entries()]
    .map(([currency, amount]) => ({ currency, amount }))
    .sort((a, b) => {
      // The list's own currency comes first, then the rest.
      if (a.currency === fallbackCurrency && b.currency !== fallbackCurrency) return -1
      if (b.currency === fallbackCurrency && a.currency !== fallbackCurrency) return 1
      return a.currency.localeCompare(b.currency)
    })
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return ''
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
}

export function todayInput(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/**
 * "Meital Cohen" → MC, "Nimrod Vein" → NV, "nimrod.vein@mail.com" → NV,
 * a single word or handle → its first letter.
 */
export function initials(value: string | null | undefined): string {
  if (!value) return '?'
  const name = value.includes('@') ? value.split('@')[0] : value
  const parts = name.trim().split(/[\s._-]+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return (parts[0]?.[0] ?? '?').toUpperCase()
}

export function normalizeItemName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

/** An item with the same name already on the list (deleted ones do not count). */
export function findDuplicateItem(items: Item[], title: string, excludeId?: string): Item | undefined {
  const name = normalizeItemName(title)
  if (!name) return undefined
  return items.find(
    (item) =>
      !item.deletedAt &&
      item.id !== excludeId &&
      normalizeItemName(item.title) === name,
  )
}

export function contributorList(items: Item[]): Contributor[] {
  const byAuthor = new Map<string, Contributor>()
  for (const item of items) {
    if (!item.createdBy && !item.createdByName) continue
    const key = item.createdBy ?? `name:${item.createdByName}`
    const existing = byAuthor.get(key) ?? {
      id: key,
      name: item.createdByName?.trim() || 'Guest',
      count: 0,
    }
    existing.count += 1
    byAuthor.set(key, existing)
  }
  return [...byAuthor.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

export function parsePriceInput(input: string): number | null {
  const cleaned = input.replace(',', '.').replace(/[^\d.]/g, '')
  if (!cleaned) return null
  const value = Number.parseFloat(cleaned)
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : null
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`
}

export const CURRENCIES = [
  { code: 'USD', label: 'US dollar' },
  { code: 'EUR', label: 'Euro' },
  { code: 'GBP', label: 'Pound' },
  { code: 'ILS', label: 'Shekel' },
  { code: 'CAD', label: 'Canadian dollar' },
  { code: 'AUD', label: 'Australian dollar' },
  { code: 'INR', label: 'Rupee' },
  { code: 'JPY', label: 'Yen' },
  { code: 'BRL', label: 'Real' },
]

export interface ColorTheme {
  key: ListColor
  label: string
  from: string
  to: string
  ink: string
  soft: string
  solid: string
  darkFrom: string
  darkTo: string
  darkInk: string
  darkSoft: string
}

export const LIST_COLORS: ColorTheme[] = [
  {
    key: 'clay', label: 'Terracotta',
    from: '#f7ddd2', to: '#eab9a4', ink: '#8f3a20', soft: '#f7e4dd', solid: '#c4553a',
    darkFrom: '#3b241c', darkTo: '#4b2c21', darkInk: '#f0b09a', darkSoft: '#3a241d',
  },
  {
    key: 'sage', label: 'Sage',
    from: '#e2ecd9', to: '#c2d8b9', ink: '#3d5c43', soft: '#e3ecdf', solid: '#557a5c',
    darkFrom: '#26332a', darkTo: '#34463a', darkInk: '#b6d6bc', darkSoft: '#24302a',
  },
  {
    key: 'amber', label: 'Honey',
    from: '#fbe9c6', to: '#f0cf92', ink: '#7d5a12', soft: '#fbeccd', solid: '#c9902f',
    darkFrom: '#362c1a', darkTo: '#47391f', darkInk: '#e9c17d', darkSoft: '#362c1a',
  },
  {
    key: 'ocean', label: 'Ocean',
    from: '#dcebf2', to: '#b3d2e0', ink: '#28506a', soft: '#deebf1', solid: '#37667f',
    darkFrom: '#1e2f38', darkTo: '#28414d', darkInk: '#a8cfe0', darkSoft: '#1e2f38',
  },
  {
    key: 'plum', label: 'Plum',
    from: '#f0dfe9', to: '#d8b9cd', ink: '#5f3453', soft: '#f1e1ec', solid: '#7a4b6b',
    darkFrom: '#32222c', darkTo: '#422d3a', darkInk: '#e0b3d0', darkSoft: '#32222c',
  },
  {
    key: 'ink', label: 'Ink',
    from: '#e4e1da', to: '#c8c3b8', ink: '#2f2b24', soft: '#e9e6df', solid: '#4a453c',
    darkFrom: '#2a2620', darkTo: '#38332b', darkInk: '#e6dfd2', darkSoft: '#2a2620',
  },
]

export function colorTheme(key: string, dark = false): ColorTheme {
  const theme = LIST_COLORS.find((c) => c.key === key) ?? LIST_COLORS[0]
  if (!dark) return theme
  return { ...theme, from: theme.darkFrom, to: theme.darkTo, ink: theme.darkInk, soft: theme.darkSoft }
}

export const LIST_EMOJIS = [
  '🎲',
  '🛒',
  '🍽️',
  '🎁',
  '🧸',
  '📚',
  '🎮',
  '🎨',
  '🏠',
  '✈️',
  '🌱',
  '💊',
  '🔧',
  '👗',
  '🎉',
  '🧴',
  '🐾',
  '🍳',
  '🏖️',
  '💡',
]

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim())
}

/** Deleted items sit in the list for this long before they are purged for good. */
export const RETENTION_DAYS = 30

export function deletedDaysLeft(deletedAt: string | null): number {
  if (!deletedAt) return RETENTION_DAYS
  const age = Date.now() - new Date(deletedAt).getTime()
  return Math.max(0, Math.ceil(RETENTION_DAYS - age / 86_400_000))
}

export function isPurgeable(deletedAt: string | null): boolean {
  if (!deletedAt) return false
  return Date.now() - new Date(deletedAt).getTime() > RETENTION_DAYS * 86_400_000
}

/** Open items keep their manual order; bought ones sink to the end, newest first. */
export function orderItems(items: Item[]): Item[] {
  return [...items].sort((a, b) => {
    if (a.checked !== b.checked) return a.checked ? 1 : -1
    if (a.checked) {
      if (a.checkedAt && b.checkedAt) return b.checkedAt.localeCompare(a.checkedAt)
      if (a.checkedAt) return -1
      if (b.checkedAt) return 1
      return a.position - b.position
    }
    return a.position - b.position || a.createdAt.localeCompare(b.createdAt)
  })
}

/** Rewrite positions to match the visual order, so every client agrees. */
export function withPositions(items: Item[]): Item[] {
  return items.map((item, index) => (item.position === index ? item : { ...item, position: index }))
}
