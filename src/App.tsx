import { useEffect } from 'react'
import { AppProvider, useApp } from './state/AppContext'
import { navigate, useRoute } from './lib/router'
import { TopBar, Logo } from './components/TopBar'
import { HomePage } from './pages/HomePage'
import { ListPage } from './pages/ListPage'
import { SharePage } from './pages/SharePage'
import { ArchivePage } from './pages/ArchivePage'
import { SnapshotPage } from './pages/SnapshotPage'
import { AuthPage } from './pages/AuthPage'

function Splash() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <div className="animate-pulse">
        <Logo size={44} />
      </div>
    </div>
  )
}

function Shell() {
  const route = useRoute()
  const { mode, user, authReady } = useApp()

  const routeKey =
    route.name === 'list' ? `list:${route.id}` : route.name === 'share' ? `share:${route.token}` : route.name

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, [routeKey])

  const needsAuth = mode === 'cloud' && !user
  const isPublicRoute = route.name === 'share' || route.name === 'snapshot'

  useEffect(() => {
    if (!needsAuth && route.name === 'auth') navigate('#/')
  }, [needsAuth, route.name])

  if (!authReady) return <Splash />
  if (needsAuth && !isPublicRoute) return <AuthPage />

  let page = <HomePage />
  if (route.name === 'list') page = <ListPage key={route.id} listId={route.id} />
  else if (route.name === 'share') page = <SharePage key={route.token} token={route.token} />
  else if (route.name === 'snapshot') page = <SnapshotPage key={route.payload.slice(0, 32)} payload={route.payload} />
  else if (route.name === 'archive') page = <ArchivePage />

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar minimal={isPublicRoute} />
      <main className="flex-1">{page}</main>
    </div>
  )
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  )
}
