import type { Item } from '../src/lib/types'
import {
  colorTheme,
  contributorList,
  currencySymbol,
  deletedDaysLeft,
  findDuplicateItem,
  formatDate,
  formatPrice,
  initials,
  isEmail,
  isPurgeable,
  normalizeItemName,
  orderItems,
  parsePriceInput,
  pluralize,
  spentByCurrency,
  todayInput,
  withPositions,
} from '../src/lib/utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

function item(partial: Partial<Item> & { title: string }): Item {
  return {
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
  vi.useRealTimers()
})

describe('initials', () => {
  it('uses the first letters of the first two words', () => {
    expect(initials('Meital Cohen')).toBe('MC')
    expect(initials('Nimrod Vein')).toBe('NV')
    expect(initials('  noa   levi  ')).toBe('NL')
  })

  it('reads a dotted or underscored email as a name', () => {
    expect(initials('nimrod.vein@mail.com')).toBe('NV')
    expect(initials('meital_cohen@example.com')).toBe('MC')
  })

  it('falls back to one letter, then to a question mark', () => {
    expect(initials('noa')).toBe('N')
    expect(initials('')).toBe('?')
    expect(initials(null)).toBe('?')
  })
})

describe('item names', () => {
  it('normalises case and whitespace', () => {
    expect(normalizeItemName('  Olive   Oil ')).toBe('olive oil')
  })

  it('finds a duplicate case-insensitively but ignores deleted and excluded items', () => {
    const items = [
      item({ id: '1', title: 'Catan' }),
      item({ id: '2', title: 'Azul', deletedAt: '2025-01-01T00:00:00.000Z' }),
      item({ id: '3', title: 'Wingspan' }),
    ]
    expect(findDuplicateItem(items, ' catan ')?.id).toBe('1')
    expect(findDuplicateItem(items, 'azul')).toBeUndefined()
    expect(findDuplicateItem(items, 'Wingspan', '3')).toBeUndefined()
    expect(findDuplicateItem(items, '')).toBeUndefined()
  })
})

describe('money', () => {
  it('formats a price in the item currency', () => {
    expect(formatPrice(44.9, 'USD')).toContain('44.9')
    expect(formatPrice(44.9, 'USD')).toContain('$')
    expect(formatPrice(120, 'ILS')).toContain('120')
    expect(formatPrice(null, 'USD')).toBe('')
  })

  it('knows the symbol of the currencies the app offers', () => {
    expect(currencySymbol('ILS')).toBe('₪')
    expect(currencySymbol('USD')).toBe('$')
  })

  it('totals checked items per currency, list currency first', () => {
    const items = [
      item({ title: 'a', checked: true, price: 10, currency: 'USD' }),
      item({ title: 'b', checked: true, price: 5, currency: 'ILS' }),
      item({ title: 'c', checked: true, price: 2.5, currency: 'USD' }),
      item({ title: 'd', checked: false, price: 100, currency: 'ILS' }),
      item({ title: 'e', checked: true, price: 7 }),
    ]
    expect(spentByCurrency(items, 'ILS')).toEqual([
      { currency: 'ILS', amount: 12 },
      { currency: 'USD', amount: 12.5 },
    ])
  })

  it('parses what people type into a price field', () => {
    expect(parsePriceInput('₪120')).toBe(120)
    expect(parsePriceInput('12,5')).toBe(12.5)
    expect(parsePriceInput(' 44.90 ')).toBe(44.9)
    expect(parsePriceInput('12.346')).toBe(12.35)
    expect(parsePriceInput('')).toBeNull()
    expect(parsePriceInput('free')).toBeNull()
  })
})

describe('dates', () => {
  it('formats a date without shifting the day', () => {
    const expected = new Intl.DateTimeFormat(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(2024, 4, 3))
    expect(formatDate('2024-05-03')).toBe(expected)
    expect(formatDate('not a date')).toBe('')
    expect(formatDate(null)).toBe('')
  })

  it('produces a yyyy-mm-dd value for date inputs', () => {
    expect(todayInput()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('counts the days left in the 30-day deleted window', () => {
    vi.useFakeTimers({ now: new Date('2025-12-10T12:00:00.000Z') })
    expect(deletedDaysLeft(null)).toBe(30)
    expect(deletedDaysLeft('2025-12-09T12:00:00.000Z')).toBe(29)
    expect(deletedDaysLeft('2025-11-01T12:00:00.000Z')).toBe(0)
    expect(isPurgeable(null)).toBe(false)
    expect(isPurgeable('2025-12-01T12:00:00.000Z')).toBe(false)
    expect(isPurgeable('2025-11-01T12:00:00.000Z')).toBe(true)
  })
})

describe('ordering', () => {
  it('keeps open items in manual order and sinks bought ones newest first', () => {
    const items = [
      item({ id: 'open-2', title: 'open 2', position: 2 }),
      item({ id: 'bought-old', title: 'old', checked: true, checkedAt: '2025-11-01T00:00:00.000Z', position: 0 }),
      item({ id: 'open-1', title: 'open 1', position: 1 }),
      item({ id: 'bought-new', title: 'new', checked: true, checkedAt: '2025-11-14T00:00:00.000Z', position: 3 }),
    ]
    expect(orderItems(items).map((entry) => entry.id)).toEqual(['open-1', 'open-2', 'bought-new', 'bought-old'])
  })

  it('puts bought items without a timestamp last, by position', () => {
    const items = [
      item({ id: 'no-date-2', title: 'b', checked: true, position: 9 }),
      item({ id: 'dated', title: 'a', checked: true, checkedAt: '2025-11-14T00:00:00.000Z' }),
      item({ id: 'no-date-1', title: 'c', checked: true, position: 2 }),
    ]
    expect(orderItems(items).map((entry) => entry.id)).toEqual(['dated', 'no-date-1', 'no-date-2'])
  })

  it('rewrites positions only where they differ', () => {
    const first = item({ id: 'a', title: 'a', position: 0 })
    const second = item({ id: 'b', title: 'b', position: 7 })
    const result = withPositions([first, second])
    expect(result[0]).toBe(first)
    expect(result[1]).not.toBe(second)
    expect(result[1].position).toBe(1)
  })
})

describe('people', () => {
  it('groups contributions and sorts by count', () => {
    const items = [
      item({ title: 'a', createdBy: 'u1', createdByName: 'Meital Cohen' }),
      item({ title: 'b', createdBy: 'u1', createdByName: 'Meital Cohen' }),
      item({ title: 'c', createdBy: 'u2', createdByName: 'Nimrod Vein' }),
      item({ title: 'd', createdByName: 'Guest' }),
      item({ title: 'e' }),
    ]
    expect(contributorList(items)).toEqual([
      { id: 'u1', name: 'Meital Cohen', count: 2 },
      { id: 'name:Guest', name: 'Guest', count: 1 },
      { id: 'u2', name: 'Nimrod Vein', count: 1 },
    ])
  })

  it('validates email addresses', () => {
    expect(isEmail('friend@example.com')).toBe(true)
    expect(isEmail(' friend@example.co.uk ')).toBe(true)
    expect(isEmail('not-an-email')).toBe(false)
    expect(isEmail('a@b')).toBe(false)
    expect(isEmail('')).toBe(false)
  })

  it('pluralises counts', () => {
    expect(pluralize(1, 'item')).toBe('1 item')
    expect(pluralize(2, 'item')).toBe('2 items')
    expect(pluralize(0, 'list', 'lists')).toBe('0 lists')
  })
})

describe('colours', () => {
  it('returns the list palette and its dark variant', () => {
    expect(colorTheme('sage').solid).toBe('#557a5c')
    expect(colorTheme('sage', true).from).toBe('#26332a')
    expect(colorTheme('unknown').key).toBe('clay')
  })
})
