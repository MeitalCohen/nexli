import { useEffect, useState } from 'react'
import { ArrowUpRight, Link2, Loader2 } from 'lucide-react'
import type { Item, ShoppingList } from '../lib/types'
import type { SnapshotPayload } from '../lib/snapshot'
import { decodeSnapshot, snapshotToItems } from '../lib/snapshot'
import { usePageTitle } from '../lib/title'
import { useApp } from '../state/AppContext'
import { navigate } from '../lib/router'
import { ListHeader } from '../components/ListHeader'
import { ItemsList } from '../components/ItemsList'

export function SnapshotPage({ payload }: { payload: string }) {
  const { backend, notify, user, mode } = useApp()
  const [snapshot, setSnapshot] = useState<SnapshotPayload | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'invalid'>('loading')
  const [importing, setImporting] = useState(false)
  usePageTitle(snapshot?.title)

  useEffect(() => {
    let alive = true
    setState('loading')
    void decodeSnapshot(payload).then((decoded) => {
      if (!alive) return
      if (!decoded) {
        setState('invalid')
        return
      }
      setSnapshot(decoded)
      setState('ready')
    })
    return () => {
      alive = false
    }
  }, [payload])

  if (state === 'loading') {
    return (
      <div className="mx-auto flex min-h-[60vh] items-center justify-center gap-2 text-[13px] text-muted">
        <Loader2 size={16} className="animate-spin" />
        Unpacking the list…
      </div>
    )
  }

  if (state === 'invalid' || !snapshot) {
    return (
      <div className="mx-auto flex min-h-[65vh] w-full max-w-md flex-col items-center justify-center px-6 text-center">
        <span className="text-[42px]">📭</span>
        <h1 className="mt-4 text-[26px]">This link arrived empty</h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
          The copy may have been cut short by the app it was sent through. Ask for the link again, or open it in a
          browser.
        </p>
        <a href="#/" className="btn btn-secondary btn-md mt-5">
          Go to Tally
          <ArrowUpRight size={15} />
        </a>
      </div>
    )
  }

  const list: ShoppingList = {
    id: 'snapshot',
    title: snapshot.title,
    subject: snapshot.subject,
    emoji: snapshot.emoji,
    color: snapshot.color,
    currency: snapshot.currency,
    ownerId: 'snapshot',
    ownerName: snapshot.owner ?? null,
    role: 'viewer',
    archivedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  const items: Item[] = snapshotToItems(snapshot, 'snapshot')
  const checked = items.filter((item) => item.checked).length

  async function importCopy() {
    setImporting(true)
    try {
      const created = await backend.importList(list, items)
      window.location.hash = `#/list/${created.id}`
      notify('Saved a copy to your lists.')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save a copy.', 'error')
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-5 pb-24 sm:px-6 sm:pt-7">
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="chip bg-paper-2 px-2.5 py-1 text-ink-2">
          <Link2 size={11} />
          Shared copy
        </span>
        <a href="#/" className="btn btn-ghost btn-sm text-muted">
          Open Tally
          <ArrowUpRight size={14} />
        </a>
      </div>

      <ListHeader list={list} total={items.length} checked={checked} canEdit={false} />

      <div className="mt-5 rounded-2xl border border-amber/30 bg-amber-soft/50 p-4">
        <p className="text-[13px] font-medium text-amber-ink">A snapshot, not a live list</p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-amber-ink/85">
          Someone sent you a copy of their Tally list. Ticking things here will not change theirs — save your own copy
          to keep working on it.
        </p>
        <button
          type="button"
          className="btn btn-primary btn-sm mt-3"
          onClick={() => {
            if (mode === 'cloud' && !user) {
              navigate('#/auth')
              return
            }
            void importCopy()
          }}
          disabled={importing}
        >
          {importing ? <Loader2 size={13} className="animate-spin" /> : null}
          {mode === 'cloud' && !user ? 'Sign in to keep a copy' : 'Save a copy to my lists'}
        </button>
      </div>

      <div className="mt-6 mb-2.5 px-1">
        <p className="text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
          {items.length ? `${items.length} items` : 'Items'}
        </p>
      </div>

      {items.length ? (
        <ItemsList
          items={items}
          list={list}
          canEdit={false}
          onToggle={() => {}}
          onOpen={() => {}}
          onReorder={() => {}}
        />
      ) : (
        <div className="rounded-3xl border border-dashed border-line-strong/70 bg-card/40 px-6 py-14 text-center">
          <p className="text-[15px] font-medium text-ink">This copy has no items</p>
        </div>
      )}
    </div>
  )
}
