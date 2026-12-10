import { useCallback, useEffect, useRef, useState } from 'react'
import type { Item, LoadedList, Scope } from '../lib/types'
import { useApp } from '../state/AppContext'

type ListStatus = 'loading' | 'ready' | 'missing' | 'error'

/**
 * Loads a list (own or via a share token) and keeps it fresh:
 * realtime in the cloud, storage events in demo mode.
 */
export function useListData(scope: Scope) {
  const { backend } = useApp()
  const key = scope.kind === 'own' ? `own:${scope.listId}` : `share:${scope.token}`
  const [status, setStatus] = useState<ListStatus>('loading')
  const [list, setList] = useState<LoadedList['list'] | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [error, setError] = useState<string>('')
  const request = useRef(0)
  const busy = useRef(false)

  const load = useCallback(
    async (quiet = false) => {
      const id = ++request.current
      if (!quiet) setStatus((current) => (current === 'ready' ? current : 'loading'))
      try {
        const result = await backend.loadList(scope)
        if (id !== request.current) return
        if (!result) {
          setStatus('missing')
          setList(null)
          setItems([])
          return
        }
        setList(result.list)
        setItems(result.items)
        setStatus('ready')
        setError('')
      } catch (err) {
        if (id !== request.current) return
        setError(err instanceof Error ? err.message : 'Something went wrong loading this list.')
        setStatus('error')
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [backend, key],
  )

  useEffect(() => {
    setStatus('loading')
    void load()
    return () => {
      request.current++
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  useEffect(() => {
    if (scope.kind !== 'own' || status !== 'ready') return
    let timer: number | undefined
    const unsubscribe = backend.subscribeItems(scope.listId, () => {
      if (busy.current) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void load(true), 700)
    })
    return () => {
      unsubscribe()
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend, scope.kind === 'own' ? scope.listId : '', status])

  return {
    status,
    list,
    items,
    error,
    setItems,
    setList,
    /** Pause background refresh while a local change is being written. */
    markBusy: (value: boolean) => {
      busy.current = value
    },
  }
}
