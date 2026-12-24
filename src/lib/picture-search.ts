/**
 * Finds a picture for an item name without the person having to look for one.
 *
 * Three sources need no account, no API key and no proxy — all of them send
 * `access-control-allow-origin: *`, so the browser can call them directly:
 *
 *  - Open Library   — book covers, exactly what you want for a book item
 *  - Wikimedia Commons — literal photos of named things ("Catan board game")
 *  - Openverse      — broad CC-licensed photos, with credit and licence info
 *
 * Everything here fails soft: a dead provider, a timeout or a blocked request
 * returns fewer (or zero) candidates, never a thrown error.
 */

export type PictureSource = 'openverse' | 'commons' | 'openlibrary'

export interface PictureCandidate {
  /** The picture to store on the item. */
  url: string
  /** A small version for the picker. */
  thumb: string
  title: string
  source: PictureSource
  credit: string | null
  license: string | null
  licenseUrl: string | null
  landingUrl: string | null
  /** How well this picture matches the name — higher is better, ~1.1 at best. */
  score: number
}

/** The subset of `fetch` this module needs, so tests can pass their own. */
export type PictureFetch = (
  url: string,
  init?: { signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>

export interface PictureSearchOptions {
  /** The list's name or subject. Nudges the ranking only — never the query. */
  hint?: string
  limit?: number
  timeoutMs?: number
  signal?: AbortSignal
  fetchImpl?: PictureFetch
  /** Set to false to skip the per-browser cache (tests, or a forced refresh). */
  cache?: boolean
}

export const PICTURE_SOURCES: Record<PictureSource, string> = {
  openverse: 'Openverse',
  commons: 'Wikimedia Commons',
  openlibrary: 'Open Library',
}

const OPENVERSE_URL = 'https://api.openverse.org/v1/images/'
const COMMONS_URL = 'https://commons.wikimedia.org/w/api.php'
const OPEN_LIBRARY_URL = 'https://openlibrary.org/search.json'

const DEFAULT_LIMIT = 6
/** How many each source is asked for: enough for a few "refresh" rounds. */
const PROVIDER_LIMIT = 20
/** How many ranked candidates are kept (and cached) per name. */
const POOL_LIMIT = 30
const DEFAULT_TIMEOUT_MS = 7000

/** Ordering nudges, not relevance: they only break near-ties. */
const SOURCE_PRIOR: Record<PictureSource, number> = {
  commons: 0.05,
  openverse: 0.03,
  openlibrary: 0.01,
}

/** An exact word is worth more than a lookalike ("Codenames" beats "Codename One"). */
const EXACT_WORD_BONUS = 0.1
/** Each extra word in the picture's title makes it a slightly less tight match. */
const EXTRA_WORD_PENALTY = 0.02

/**
 * A book cover that merely shares one word is noise, while a Commons photo
 * titled with two of three words is usually right — so each source has its own
 * bar for "relevant enough to show".
 */
const MIN_COVERAGE: Record<PictureSource, number> = {
  openlibrary: 0.8,
  commons: 0.5,
  openverse: 0.34,
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'of', 'and', 'or', 'for', 'with', 'to', 'in', 'on', 'at',
  'my', 'our', 'some', 'any', 'new', 'used',
])

/* ------------------------------------------------------------------ words */

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter((word) => word.length > 1 && !STOP_WORDS.has(word))
}

function sameWord(a: string, b: string): boolean {
  if (a === b) return true
  // "mug" should match "mugs", but "cat" should not match "catalogue".
  if (a.length < 4 || b.length < 4) return false
  return a.startsWith(b) || b.startsWith(a)
}

function coverage(query: string[], text: string): number {
  if (!query.length) return 0
  const haystack = words(text)
  let hits = 0
  for (const term of query) {
    if (haystack.some((word) => sameWord(term, word))) hits += 1
  }
  return hits / query.length
}

/**
 * What to ask the providers. Only the item's own name: adding the list's name
 * or subject looks like it should help, but a category such as "Games night"
 * turns a good search into no results.
 */
export function pictureQuery(title: string): string {
  return title.replace(/\s+/g, ' ').trim().slice(0, 90)
}

/**
 * True when the picture's own title starts with the item name — the pattern
 * real product photos follow ("Codenames Duet", "Oat milk glass"). Used to keep
 * unattended fetching from attaching, say, a photo of the actress Madhuri
 * Dixit to an item called "Dixit".
 */
export function titleStartsWithName(candidateTitle: string, name: string): boolean {
  const normalize = (text: string) =>
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
  const needle = normalize(name)
  const haystack = normalize(candidateTitle)
  if (!needle) return false
  return haystack === needle || haystack.startsWith(`${needle} `)
}

/**
 * True when the picture's title also mentions the list's own subject — the
 * difference between "Eggs in Wingspan board game" (right) and "Madhuri Dixit"
 * (a person with the same surname) for a list called Board games.
 */
export function sharesListContext(candidateTitle: string, hint: string | undefined): boolean {
  const context = words(hint ?? '')
  if (!context.length) return false
  const haystack = words(candidateTitle)
  return context.some((word) => haystack.some((term) => sameWord(word, term)))
}

/* ---------------------------------------------------------------- ranking */

/**
 * Keeps candidates whose own title overlaps the item name enough to be about
 * the same thing, then orders them. Exported so the ranking can be tested
 * without touching the network.
 */
export function rankCandidates(
  candidates: Array<Omit<PictureCandidate, 'score'>>,
  title: string,
  limit = DEFAULT_LIMIT,
  hint?: string,
): PictureCandidate[] {
  const query = words(title)
  const context = words(hint ?? '')
  const seen = new Set<string>()
  const ranked: PictureCandidate[] = []

  for (const candidate of candidates) {
    if (!candidate.url) continue
    const key = candidate.url.split('?')[0]
    if (seen.has(key)) continue

    const text = `${candidate.title} ${candidate.credit ?? ''}`
    const haystack = words(text)
    const score = coverage(query, text)
    if (score < MIN_COVERAGE[candidate.source]) continue

    const exact = query.filter((term) => haystack.includes(term)).length / Math.max(1, query.length)
    const extra = Math.min(0.1, Math.max(0, haystack.length - query.length) * EXTRA_WORD_PENALTY)
    // "Dixit" in a list called Board games should prefer the card game over the
    // actress. Context only ever adds a small nudge to a picture that already
    // matches the name.
    const contextHits = context.filter((word) => haystack.some((term) => sameWord(word, term))).length
    const contextBonus = Math.min(0.06, contextHits * 0.03)
    // Priors and bonuses only break near-ties; they never outweigh a real match.
    const total = score + exact * EXACT_WORD_BONUS + SOURCE_PRIOR[candidate.source] + contextBonus - extra

    seen.add(key)
    ranked.push({ ...candidate, score: Number(total.toFixed(3)) })
  }

  return ranked
    .sort((a, b) => b.score - a.score || a.title.length - b.title.length)
    .slice(0, limit)
}

/* ------------------------------------------------------------- providers */

function stripHtml(value: string | undefined): string | null {
  if (!value) return null
  const text = value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return text || null
}

interface ProviderContext {
  query: string
  fetchImpl: PictureFetch
  signal: AbortSignal
}

async function getJson(context: ProviderContext, url: string): Promise<unknown> {
  try {
    const response = await context.fetchImpl(url, { signal: context.signal })
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const str = (value: unknown): string | null => (typeof value === 'string' && value ? value : null)
const num = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

/** Open Library covers — the reliable source for anything that is a book. */
async function fromOpenLibrary(context: ProviderContext): Promise<Array<Omit<PictureCandidate, 'score'>>> {
  const url = new URL(OPEN_LIBRARY_URL)
  url.searchParams.set('title', context.query)
  url.searchParams.set('limit', String(PROVIDER_LIMIT))
  url.searchParams.set('fields', 'title,cover_i,author_name,key')

  const data = await getJson(context, url.toString())
  const docs = isRecord(data) && Array.isArray(data.docs) ? data.docs : []

  return docs.flatMap((doc): Array<Omit<PictureCandidate, 'score'>> => {
    if (!isRecord(doc)) return []
    const cover = num(doc.cover_i)
    const title = str(doc.title)
    if (!cover || !title) return []
    const authors = Array.isArray(doc.author_name) ? doc.author_name.filter((a): a is string => typeof a === 'string') : []
    return [
      {
        url: `https://covers.openlibrary.org/b/id/${cover}-L.jpg`,
        thumb: `https://covers.openlibrary.org/b/id/${cover}-M.jpg`,
        title,
        source: 'openlibrary',
        credit: authors.length ? `${authors[0]} · Open Library` : 'Open Library',
        license: null,
        licenseUrl: null,
        landingUrl: str(doc.key) ? `https://openlibrary.org${String(doc.key)}` : 'https://openlibrary.org',
      },
    ]
  })
}

/** Wikimedia Commons — real photographs, usually labelled with the thing's name. */
async function fromCommons(context: ProviderContext): Promise<Array<Omit<PictureCandidate, 'score'>>> {
  const url = new URL(COMMONS_URL)
  url.searchParams.set('action', 'query')
  url.searchParams.set('generator', 'search')
  url.searchParams.set('gsrsearch', `filetype:bitmap ${context.query}`)
  url.searchParams.set('gsrnamespace', '6')
  url.searchParams.set('gsrlimit', String(PROVIDER_LIMIT))
  url.searchParams.set('prop', 'imageinfo')
  url.searchParams.set('iiprop', 'url|extmetadata')
  url.searchParams.set('iiurlwidth', '640')
  url.searchParams.set('format', 'json')
  url.searchParams.set('origin', '*')

  const data = await getJson(context, url.toString())
  const pages = isRecord(data) && isRecord(data.query) && isRecord(data.query.pages) ? data.query.pages : {}

  return Object.values(pages).flatMap((page): Array<Omit<PictureCandidate, 'score'>> => {
    if (!isRecord(page)) return []
    const info = Array.isArray(page.imageinfo) && isRecord(page.imageinfo[0]) ? page.imageinfo[0] : null
    if (!info) return []
    const picture = str(info.thumburl) ?? str(info.url)
    if (!picture) return []
    const meta = isRecord(info.extmetadata) ? info.extmetadata : {}
    const field = (key: string): unknown => (isRecord(meta[key]) ? (meta[key] as Record<string, unknown>).value : undefined)
    const fileTitle = (str(page.title) ?? '').replace(/^File:/i, '').replace(/\.[a-z]{2,4}$/i, '')
    return [
      {
        url: picture,
        thumb: str(info.thumburl) ?? picture,
        title: fileTitle,
        source: 'commons',
        credit: stripHtml(typeof field('Artist') === 'string' ? (field('Artist') as string) : undefined),
        license: stripHtml(typeof field('LicenseShortName') === 'string' ? (field('LicenseShortName') as string) : undefined),
        licenseUrl: stripHtml(typeof field('LicenseUrl') === 'string' ? (field('LicenseUrl') as string) : undefined),
        landingUrl: str(info.descriptionurl),
      },
    ]
  })
}

/** Openverse — a wide net of CC-licensed photographs, with licence metadata. */
async function fromOpenverse(context: ProviderContext): Promise<Array<Omit<PictureCandidate, 'score'>>> {
  const url = new URL(OPENVERSE_URL)
  url.searchParams.set('q', context.query)
  url.searchParams.set('page_size', String(PROVIDER_LIMIT))
  url.searchParams.set('mature', 'false')
  url.searchParams.set('license', 'cc0,pdm,by,by-sa')

  const data = await getJson(context, url.toString())
  const results = isRecord(data) && Array.isArray(data.results) ? data.results : []

  return results.flatMap((result): Array<Omit<PictureCandidate, 'score'>> => {
    if (!isRecord(result)) return []
    const picture = str(result.url)
    if (!picture) return []
    // Anything under roughly 300px looks like a smudge in a picture tile.
    if (num(result.width) > 0 && num(result.width) < 300) return []
    if (num(result.height) > 0 && num(result.height) < 300) return []
    const license = str(result.license)
    const version = str(result.license_version)
    return [
      {
        url: picture,
        thumb: str(result.thumbnail) ?? picture,
        title: str(result.title) ?? '',
        source: 'openverse',
        credit: [str(result.creator), str(result.provider)].filter(Boolean).join(' · ') || null,
        license: license ? [license.toUpperCase(), version].filter(Boolean).join(' ') : null,
        licenseUrl: str(result.license_url),
        landingUrl: str(result.foreign_landing_url),
      },
    ]
  })
}

/* -------------------------------------------------------------- timeouts */

function timeoutSignal(parent: AbortSignal | undefined, ms: number) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  const onAbort = () => controller.abort()
  if (parent) {
    if (parent.aborted) onAbort()
    else parent.addEventListener('abort', onAbort, { once: true })
  }
  return {
    signal: controller.signal,
    done() {
      clearTimeout(timer)
      parent?.removeEventListener('abort', onAbort)
    },
  }
}

/* ---------------------------------------------------------------- cache */

const CACHE_PREFIX = 'nexli.pictures.q.'
const CREDIT_KEY = 'nexli.pictures.credits'
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000
const CACHE_MAX_ENTRIES = 20
const CREDIT_MAX_ENTRIES = 200

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function cacheKey(title: string): string {
  const text = title.trim().toLowerCase()
  let hash = 0
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) | 0
  }
  return `${CACHE_PREFIX}${Math.abs(hash).toString(36)}-${text.slice(0, 24).replace(/[^\p{L}\p{N}]+/gu, '-')}`
}

interface CachedPictures {
  at: number
  items: PictureCandidate[]
}

function readCache(title: string): PictureCandidate[] | null {
  const store = storage()
  if (!store) return null
  try {
    const raw = store.getItem(cacheKey(title))
    if (!raw) return null
    const parsed = JSON.parse(raw) as CachedPictures
    if (!parsed || !Array.isArray(parsed.items) || Date.now() - parsed.at > CACHE_TTL_MS) {
      store.removeItem(cacheKey(title))
      return null
    }
    return parsed.items
  } catch {
    return null
  }
}

function writeCache(title: string, items: PictureCandidate[]): void {
  const store = storage()
  if (!store) return
  try {
    // Keep the store small: drop the oldest picture queries once there are too many.
    const keys = Object.keys(store).filter((key) => key.startsWith(CACHE_PREFIX))
    if (keys.length >= CACHE_MAX_ENTRIES) {
      keys
        .map((key) => {
          try {
            return { key, at: (JSON.parse(store.getItem(key) ?? '{}') as CachedPictures).at ?? 0 }
          } catch {
            return { key, at: 0 }
          }
        })
        .sort((a, b) => a.at - b.at)
        .slice(0, keys.length - CACHE_MAX_ENTRIES + 1)
        .forEach((entry) => store.removeItem(entry.key))
    }
    store.setItem(cacheKey(title), JSON.stringify({ at: Date.now(), items } satisfies CachedPictures))
  } catch {
    /* a full or unavailable store is not an error here */
  }
}

/* -------------------------------------------------------------- credits */

export interface PictureCredit {
  credit: string | null
  license: string | null
  licenseUrl: string | null
  landingUrl: string | null
  source: PictureSource
}

/** Remembers who took a picture, so the credit can be shown with the item. */
export function rememberCredit(candidate: PictureCandidate): void {
  const store = storage()
  if (!store) return
  try {
    const raw = store.getItem(CREDIT_KEY)
    const all = raw ? (JSON.parse(raw) as Record<string, PictureCredit>) : {}
    all[candidate.url] = {
      credit: candidate.credit,
      license: candidate.license,
      licenseUrl: candidate.licenseUrl,
      landingUrl: candidate.landingUrl,
      source: candidate.source,
    }
    const entries = Object.entries(all)
    const trimmed =
      entries.length > CREDIT_MAX_ENTRIES
        ? Object.fromEntries(entries.slice(entries.length - CREDIT_MAX_ENTRIES))
        : all
    store.setItem(CREDIT_KEY, JSON.stringify(trimmed))
  } catch {
    /* ignore */
  }
}

export function creditFor(url: string | null | undefined): PictureCredit | null {
  const store = storage()
  if (!store || !url) return null
  try {
    const raw = store.getItem(CREDIT_KEY)
    if (!raw) return null
    const all = JSON.parse(raw) as Record<string, PictureCredit>
    return all[url] ?? null
  } catch {
    return null
  }
}

/* ------------------------------------------------------------------ main */

/**
 * Every picture worth offering for this name, best first — up to `POOL_LIMIT`.
 * This is what the finder pages through: refreshing shows the next few rather
 * than paying for another round of requests.
 *
 * Asks all three sources at once and keeps only the pictures whose titles
 * really do overlap the item name. Resolves to `[]` when nothing matches or
 * the network is unavailable.
 */
export async function findPicturePool(
  title: string,
  options: PictureSearchOptions = {},
): Promise<PictureCandidate[]> {
  const name = title.trim()
  if (!name) return []

  const cached = options.cache !== false ? readCache(name) : null
  if (cached) return cached

  const timeout = timeoutSignal(options.signal, options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  const context: ProviderContext = {
    query: pictureQuery(name),
    // Called as a plain function: `fetch` throws "Illegal invocation" when its
    // `this` is not the window, and `context.fetchImpl(...)` would do exactly that.
    fetchImpl: options.fetchImpl ?? ((url, init) => globalThis.fetch(url, init)),
    signal: timeout.signal,
  }

  try {
    const settled = await Promise.allSettled([
      fromOpenLibrary(context),
      fromCommons(context),
      fromOpenverse(context),
    ])
    const found = settled.flatMap((result) => (result.status === 'fulfilled' ? result.value : []))
    // Rank against the item's own name: the list context helped the search but
    // must not make a good match look partial.
    const ranked = rankCandidates(found, name, POOL_LIMIT, options.hint)
    writeCache(name, ranked)
    return ranked
  } finally {
    timeout.done()
  }
}

/**
 * The first few pictures for this name — what the picker shows at once.
 * `limit: 0` returns the whole pool.
 */
export async function findPictures(title: string, options: PictureSearchOptions = {}): Promise<PictureCandidate[]> {
  const pool = await findPicturePool(title, options)
  const limit = options.limit ?? DEFAULT_LIMIT
  return limit > 0 ? pool.slice(0, limit) : pool
}

/**
 * The single best picture, or null when nothing matched well enough to use.
 * The default bar is deliberately high: this path attaches a picture without
 * asking, so a partial title match is not good enough.
 */
export async function findBestPicture(
  title: string,
  options: PictureSearchOptions & { minScore?: number; requireNameAtStart?: boolean } = {},
): Promise<PictureCandidate | null> {
  const ranked = await findPictures(title, { ...options, limit: 6 })
  const minScore = options.minScore ?? 0.9

  for (const candidate of ranked) {
    if (candidate.score < minScore) continue
    if (
      options.requireNameAtStart &&
      !titleStartsWithName(candidate.title, title) &&
      !sharesListContext(candidate.title, options.hint)
    ) {
      continue
    }
    return candidate
  }
  return null
}
