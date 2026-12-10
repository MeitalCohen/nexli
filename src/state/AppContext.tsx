import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { Backend, SignUpResult } from '../lib/backend'
import { cloudBackend } from '../lib/backends/cloud'
import { localBackend } from '../lib/backends/local'
import { cloudEnabled } from '../lib/supabase'
import type { AppUser, ListSummary, OAuthProvider } from '../lib/types'
import { uid } from '../lib/utils'

type Tone = 'default' | 'success' | 'error'

interface Toast {
  id: string
  message: string
  tone: Tone
}

interface AppContextValue {
  backend: Backend
  mode: 'local' | 'cloud'
  user: AppUser | null
  authReady: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string, name: string) => Promise<SignUpResult>
  signInWithProvider: (provider: OAuthProvider) => Promise<void>
  signOut: () => Promise<void>
  updateProfileName: (name: string) => Promise<void>
  lists: ListSummary[]
  listsLoading: boolean
  refreshLists: () => Promise<void>
  reorderLists: (orderedIds: string[]) => void
  notify: (message: string, tone?: Tone) => void
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const backend = useMemo<Backend>(() => (cloudEnabled ? cloudBackend : localBackend), [])
  const [user, setUser] = useState<AppUser | null>(null)
  const [authReady, setAuthReady] = useState(!cloudEnabled)
  const [lists, setLists] = useState<ListSummary[]>([])
  const [listsLoading, setListsLoading] = useState(true)
  const [toasts, setToasts] = useState<Toast[]>([])
  const timers = useRef(new Map<string, number>())

  useEffect(() => {
    let alive = true
    backend
      .currentUser()
      .then((next) => {
        if (!alive) return
        setUser(next)
        setAuthReady(true)
      })
      .catch(() => {
        if (alive) setAuthReady(true)
      })
    const unsubscribe = backend.onAuthStateChange((next) => {
      if (alive) setUser(next)
    })
    return () => {
      alive = false
      unsubscribe()
    }
  }, [backend])

  const notify = useCallback((message: string, tone: Tone = 'default') => {
    const id = uid()
    setToasts((current) => [...current.slice(-2), { id, message, tone }])
    const timer = window.setTimeout(() => {
      setToasts((current) => current.filter((t) => t.id !== id))
      timers.current.delete(id)
    }, 4200)
    timers.current.set(id, timer)
  }, [])

  const refreshLists = useCallback(async () => {
    if (!user) {
      setLists([])
      setListsLoading(false)
      return
    }
    setListsLoading(true)
    try {
      setLists(await backend.listSummaries())
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load your lists.', 'error')
    } finally {
      setListsLoading(false)
    }
  }, [backend, notify, user])

  useEffect(() => {
    if (!authReady) return
    void refreshLists()
  }, [authReady, refreshLists])

  const reorderLists = useCallback(
    (orderedIds: string[]) => {
      setLists((current) => {
        const byId = new Map(current.map((list) => [list.id, list]))
        const ordered = orderedIds
          .map((id) => byId.get(id))
          .filter((list): list is ListSummary => Boolean(list))
        const rest = current.filter((list) => !orderedIds.includes(list.id))
        return [...ordered, ...rest]
      })
      void backend.setListOrder(orderedIds).catch((err) => {
        notify(err instanceof Error ? err.message : 'Could not save the new order.', 'error')
      })
    },
    [backend, notify],
  )

  useEffect(() => {
    if (!user) return
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshLists()
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [user, refreshLists])

  useEffect(() => {
    const map = timers.current
    return () => {
      for (const timer of map.values()) window.clearTimeout(timer)
    }
  }, [])

  const value = useMemo<AppContextValue>(
    () => ({
      backend,
      mode: backend.mode,
      user,
      authReady,
      signIn: async (email, password) => {
        await backend.signIn(email, password)
        notify('Welcome back.')
      },
      signUp: async (email, password, name) => {
        const result = await backend.signUp(email, password, name)
        if (result.needsConfirmation) {
          notify('Check your inbox to confirm the address, then sign in.')
        } else {
          notify('Your account is ready.')
        }
        return result
      },
      signInWithProvider: async (provider) => {
        await backend.signInWithProvider(provider)
      },
      signOut: async () => {
        await backend.signOut()
        setLists([])
        notify('Signed out.')
      },
      updateProfileName: async (name: string) => {
        await backend.updateProfileName(name)
        setUser((current) => (current ? { ...current, name: name.trim() } : current))
        notify('Your name is saved.')
      },
      lists,
      listsLoading,
      refreshLists,
      reorderLists,
      notify,
    }),
    [authReady, backend, lists, listsLoading, notify, refreshLists, reorderLists, user],
  )

  return (
    <AppContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[100] flex flex-col items-center gap-2 px-4 sm:bottom-8">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={[
              'animate-rise pointer-events-auto max-w-[min(92vw,26rem)] rounded-full border px-4 py-2.5 text-[13px] font-medium shadow-lift backdrop-blur',
              toast.tone === 'error'
                ? 'border-clay/30 bg-clay-soft/95 text-clay-deep'
                : toast.tone === 'success'
                  ? 'border-sage/30 bg-sage-soft/95 text-sage'
                  : 'border-line bg-card/95 text-ink',
            ].join(' ')}
            role="status"
          >
            {toast.message}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  )
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}
