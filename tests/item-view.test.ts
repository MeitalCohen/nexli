// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { isItemView, itemViewStorageKey, readItemView, writeItemView } from '../src/hooks/useItemView'

beforeEach(() => {
  localStorage.clear()
})

describe('how a list is shown', () => {
  it('starts as rows when nothing is saved', () => {
    expect(readItemView('list-a')).toBe('list')
  })

  it('remembers pictures for each list on its own', () => {
    writeItemView('list-a', 'grid')
    expect(readItemView('list-a')).toBe('grid')
    expect(readItemView('list-b')).toBe('list')
    expect(itemViewStorageKey('list-a')).toBe('nexli.view.list-a')
  })

  it('goes back to rows when asked', () => {
    writeItemView('list-a', 'grid')
    writeItemView('list-a', 'list')
    expect(readItemView('list-a')).toBe('list')
  })

  it('ignores a value it does not know', () => {
    localStorage.setItem(itemViewStorageKey('list-a'), 'mosaic')
    expect(readItemView('list-a')).toBe('list')
    expect(isItemView('mosaic')).toBe(false)
    expect(isItemView('grid')).toBe(true)
    expect(isItemView(null)).toBe(false)
  })
})
