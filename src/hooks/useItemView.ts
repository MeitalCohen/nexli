import { useCallback, useState } from 'react'

/** Rows with details, or a wall of pictures with small names underneath. */
export type ItemView = 'list' | 'grid'

export function isItemView(value: string | null | undefined): value is ItemView {
  return value === 'list' || value === 'grid'
}

export function itemViewStorageKey(key: string): string {
  return `nexli.view.${key}`
}

/** What this list was last shown as — rows when nothing usable is saved. */
export function readItemView(key: string): ItemView {
  try {
    const stored = localStorage.getItem(itemViewStorageKey(key))
    return isItemView(stored) ? stored : 'list'
  } catch {
    return 'list'
  }
}

export function writeItemView(key: string, view: ItemView): void {
  try {
    localStorage.setItem(itemViewStorageKey(key), view)
  } catch {
    /* storage can be unavailable */
  }
}

/** Remembers how each list is shown — pictures or rows — per browser. */
export function useItemView(key: string): [ItemView, (view: ItemView) => void] {
  const [view, setView] = useState<ItemView>(() => readItemView(key))

  const update = useCallback(
    (next: ItemView) => {
      setView(next)
      writeItemView(key, next)
    },
    [key],
  )

  return [view, update]
}
