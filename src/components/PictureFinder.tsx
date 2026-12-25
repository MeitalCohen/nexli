import { useEffect, useRef, useState } from 'react'
import { RefreshCw, Sparkles } from 'lucide-react'
import { PICTURE_SOURCES, findPicturePool, type PictureCandidate } from '../lib/picture-search'

const SHOWN = 6

/**
 * A small strip of pictures found from the item's name. Nothing is applied
 * until one is tapped — the person stays in charge of what the item looks like.
 * Refresh offers the next pictures from the pool, and only asks the sources
 * again once that pool is used up.
 */
export function PictureFinder({
  title,
  hint,
  onPick,
}: {
  title: string
  /** The list's own name — nudges which picture comes first, nothing more. */
  hint?: string
  onPick: (picture: PictureCandidate) => void
}) {
  const [pool, setPool] = useState<PictureCandidate[]>([])
  const [offset, setOffset] = useState(0)
  const [status, setStatus] = useState<'idle' | 'loading' | 'done'>('idle')
  const [refreshing, setRefreshing] = useState(false)
  const [exhausted, setExhausted] = useState(false)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  useEffect(() => {
    const name = title.trim()
    setOffset(0)
    setExhausted(false)
    if (!name) {
      setPool([])
      setStatus('idle')
      return
    }
    setStatus('loading')
    const timer = window.setTimeout(() => {
      void findPicturePool(name, { hint }).then((found) => {
        if (!alive.current) return
        setPool(found)
        setStatus('done')
      })
    }, 450)
    return () => window.clearTimeout(timer)
  }, [title, hint])

  async function refresh() {
    const name = title.trim()
    if (!name || refreshing || status !== 'done' || exhausted) return

    // Already have more candidates than are on screen? Show the next six.
    if (offset + SHOWN < pool.length) {
      setOffset(offset + SHOWN)
      return
    }

    // Used up the pool: ask the sources once more, skipping the cache.
    setRefreshing(true)
    try {
      const fresh = await findPicturePool(name, { hint, cache: false })
      if (!alive.current) return
      const known = new Set(pool.map((picture) => picture.url))
      const added = fresh.filter((picture) => !known.has(picture.url))
      if (added.length) {
        // Continue right after everything already seen, even when the pool was
        // shorter than one screen — otherwise the new pictures land past the
        // offset and never become visible.
        setOffset(pool.length)
        setPool([...pool, ...added])
      } else {
        setExhausted(true)
      }
    } finally {
      if (alive.current) setRefreshing(false)
    }
  }

  const searching = status === 'loading'
  const visible = pool.slice(offset, offset + SHOWN)
  const canRefresh = Boolean(title.trim()) && !searching && !refreshing && !exhausted

  return (
    <div className="animate-rise rounded-xl border border-line bg-paper/50 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-ink-2">
          <Sparkles size={12} className="text-clay" />
          {searching ? 'Looking for pictures…' : 'Pictures we found'}
        </p>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={!canRefresh}
          title="Show six other pictures"
          className="btn btn-ghost btn-sm h-7 gap-1 px-2 text-[11px] text-muted hover:text-ink"
        >
          <RefreshCw size={11} className={refreshing ? 'animate-spin' : undefined} />
          {refreshing ? 'Asking…' : 'Refresh'}
        </button>
      </div>

      {!title.trim() ? (
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">Name the item first, then we can look.</p>
      ) : null}

      {searching ? (
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {[0, 1, 2, 3, 4, 5].map((slot) => (
            <div key={slot} className="aspect-square animate-pulse rounded-lg bg-paper-2" />
          ))}
        </div>
      ) : null}

      {!searching && visible.length ? (
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {visible.map((picture) => (
            <button
              key={picture.url}
              type="button"
              onClick={() => onPick(picture)}
              title={`${picture.title || 'Picture'} · ${PICTURE_SOURCES[picture.source]}${picture.license ? ` · ${picture.license}` : ''}`}
              aria-label={`Use the picture from ${PICTURE_SOURCES[picture.source]}`}
              className="group relative aspect-square overflow-hidden rounded-lg border border-line bg-paper-2 transition hover:border-clay/60 hover:shadow-card"
            >
              <img
                src={picture.thumb}
                alt=""
                loading="lazy"
                draggable={false}
                className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.04]"
                onError={(event) => {
                  event.currentTarget.style.opacity = '0'
                }}
              />
              <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-ink/70 px-1 py-0.5 text-[9px] font-medium text-white opacity-0 transition group-hover:opacity-100">
                {PICTURE_SOURCES[picture.source]}
              </span>
            </button>
          ))}
        </div>
      ) : null}

      {status === 'done' && !pool.length && title.trim() ? (
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
          Nothing matched “{title.trim()}”. A more specific name helps, or paste a link below.
        </p>
      ) : null}

      {status === 'done' && pool.length ? (
        <p className="mt-2 text-[10px] leading-relaxed text-muted">
          {exhausted
            ? 'That is every picture we found — a more specific name may help, or paste a link.'
            : `Showing ${offset + 1}–${offset + visible.length} of ${pool.length} from Openverse, Wikimedia Commons and Open Library.`}
        </p>
      ) : null}
    </div>
  )
}
