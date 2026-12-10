import { useEffect } from 'react'

const BASE = 'Tally — every list, one calm place'

/** Keeps the browser tab in step with whatever the person is looking at. */
export function usePageTitle(title?: string | null) {
  useEffect(() => {
    document.title = title ? `${title} · Tally` : BASE
    return () => {
      document.title = BASE
    }
  }, [title])
}
