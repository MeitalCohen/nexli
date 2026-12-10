import { useCallback, useState } from 'react'

export type ItemSort = 'manual' | 'name' | 'date'

const isSort = (value: string | null): value is ItemSort =>
  value === 'manual' || value === 'name' || value === 'date'

/** Remembers how each list is sorted, per browser. */
export function useItemSort(key: string): [ItemSort, (mode: ItemSort) => void] {
  const storageKey = `nexli.sort.${key}`
  const [sort, setSort] = useState<ItemSort>(() => {
    try {
      const stored = localStorage.getItem(storageKey)
      return isSort(stored) ? stored : 'manual'
    } catch {
      return 'manual'
    }
  })

  const update = useCallback(
    (mode: ItemSort) => {
      setSort(mode)
      try {
        localStorage.setItem(storageKey, mode)
      } catch {
        /* ignore */
      }
    },
    [storageKey],
  )

  return [sort, update]
}
