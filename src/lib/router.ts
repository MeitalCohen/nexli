import { useEffect, useState } from 'react'

export type Route =
  | { name: 'home' }
  | { name: 'list'; id: string }
  | { name: 'share'; token: string }
  | { name: 'snapshot'; payload: string }
  | { name: 'archive' }
  | { name: 'auth' }

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#\/?/, '')
  const [head, ...rest] = path.split('/')
  if (head === 'list' && rest[0]) return { name: 'list', id: decodeURIComponent(rest[0]) }
  if (head === 's' && rest[0]) return { name: 'share', token: decodeURIComponent(rest[0]) }
  if (head === 'p' && rest[0]) return { name: 'snapshot', payload: rest.join('/') }
  if (head === 'archive') return { name: 'archive' }
  if (head === 'auth') return { name: 'auth' }
  return { name: 'home' }
}

export function navigate(to: string) {
  const target = to.startsWith('#') ? to : `#${to}`
  if (window.location.hash === target) {
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  } else {
    window.location.hash = target
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash))
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash))
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}
