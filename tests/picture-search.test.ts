// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  creditFor,
  findBestPicture,
  findPicturePool,
  findPictures,
  pictureQuery,
  rankCandidates,
  rememberCredit,
  sharesListContext,
  titleStartsWithName,
  type PictureCandidate,
  type PictureFetch,
} from '../src/lib/picture-search'

type Raw = Omit<PictureCandidate, 'score'>

const raw = (over: Partial<Raw> & { url: string }): Raw => ({
  thumb: over.url,
  title: '',
  source: 'openverse',
  credit: null,
  license: null,
  licenseUrl: null,
  landingUrl: null,
  ...over,
})

/** A fetch that answers from a table of host → JSON body, and counts calls. */
function fakeFetch(bodies: Record<string, unknown>, calls: string[] = []): PictureFetch {
  return async (url) => {
    calls.push(url)
    for (const [host, body] of Object.entries(bodies)) {
      if (url.includes(host)) return { ok: true, status: 200, json: async () => body }
    }
    return { ok: false, status: 404, json: async () => null }
  }
}

const commonsPage = (title: string, thumb: string) => ({
  query: {
    pages: {
      '1': {
        title: `File:${title}.jpg`,
        imageinfo: [
          {
            thumburl: thumb,
            url: thumb.replace('/thumb/', '/full/'),
            descriptionurl: 'https://commons.wikimedia.org/wiki/File:Catan.jpg',
            thumbwidth: 640,
            thumbheight: 480,
            extmetadata: {
              Artist: { value: '<a href="#">Jane Doe</a>' },
              LicenseShortName: { value: 'CC BY-SA 4.0' },
              LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0/' },
            },
          },
        ],
      },
    },
  },
})

const openverseBody = {
  results: [
    {
      url: 'https://img.example/catan.jpg',
      thumbnail: 'https://img.example/catan-thumb.jpg',
      title: 'Catan board game',
      creator: 'Sam Smith',
      provider: 'flickr',
      license: 'by',
      license_version: '2.0',
      license_url: 'https://creativecommons.org/licenses/by/2.0/',
      foreign_landing_url: 'https://example.org/catan',
      width: 1024,
      height: 768,
    },
    // too small to be useful
    { url: 'https://img.example/tiny.jpg', title: 'Catan', width: 120, height: 90 },
    // nothing to do with the name
    { url: 'https://img.example/dog.jpg', title: 'A dog on a beach', width: 1000, height: 800 },
  ],
}

const openLibraryBody = {
  docs: [{ title: 'Catan', cover_i: 4242, author_name: ['Klaus Teuber'], key: '/works/OL1W' }],
}

beforeEach(() => {
  localStorage.clear()
})

describe('the name we search for', () => {
  it('tidies whitespace and keeps the query short', () => {
    expect(pictureQuery('  Board   games  ')).toBe('Board games')
    expect(pictureQuery('x'.repeat(400)).length).toBe(90)
    expect(pictureQuery('   ')).toBe('')
  })
})

describe('choosing between candidates', () => {
  it('drops pictures that are not about the name', () => {
    const ranked = rankCandidates(
      [raw({ url: 'https://a/1.jpg', title: 'Catan board game' }), raw({ url: 'https://a/2.jpg', title: 'A dog' })],
      'Catan',
    )
    expect(ranked.map((picture) => picture.url)).toEqual(['https://a/1.jpg'])
  })

  it('keeps one copy of the same picture', () => {
    const ranked = rankCandidates(
      [
        raw({ url: 'https://a/catan.jpg', title: 'Catan' }),
        raw({ url: 'https://a/catan.jpg?utm=1', title: 'Catan again' }),
      ],
      'Catan',
    )
    expect(ranked).toHaveLength(1)
  })

  it('puts the closest title first and caps the list', () => {
    const many = Array.from({ length: 9 }, (_, index) =>
      raw({ url: `https://a/${index}.jpg`, title: index === 7 ? 'Catan' : 'Catan board game extra words' }),
    )
    const ranked = rankCandidates(many, 'Catan', 6)
    expect(ranked).toHaveLength(6)
    // the bare name wins the tie against the wordier titles
    expect(ranked[0].url).toBe('https://a/7.jpg')
    expect(ranked[0].score).toBeGreaterThanOrEqual(ranked[1].score)
  })

  it('lets the list context break a tie between two people and things', () => {
    const ranked = rankCandidates(
      [
        raw({ url: 'https://a/actress.jpg', title: 'Madhuri Dixit', source: 'commons' }),
        raw({ url: 'https://a/game.jpg', title: 'Dixit card game', source: 'commons' }),
      ],
      'Dixit',
      undefined,
      'Board games',
    )
    expect(ranked[0].url).toBe('https://a/game.jpg')
  })

  it('prefers Wikimedia Commons when the titles agree equally', () => {
    const ranked = rankCandidates(
      [
        raw({ url: 'https://a/ov.jpg', title: 'Catan', source: 'openverse' }),
        raw({ url: 'https://a/commons.jpg', title: 'Catan', source: 'commons' }),
      ],
      'Catan',
    )
    expect(ranked[0].url).toBe('https://a/commons.jpg')
  })
})

describe('asking the three sources', () => {
  it('merges what comes back and keeps the credit', async () => {
    const calls: string[] = []
    const found = await findPictures('Catan', {
      fetchImpl: fakeFetch(
        {
          'openverse.org': openverseBody,
          'commons.wikimedia.org': commonsPage('Catan board', 'https://upload.example/catan.jpg'),
          'openlibrary.org': openLibraryBody,
        },
        calls,
      ),
    })

    expect(calls).toHaveLength(3)
    // the tiny picture and the dog are gone
    expect(found.map((picture) => picture.url)).not.toContain('https://img.example/tiny.jpg')
    expect(found.map((picture) => picture.url)).not.toContain('https://img.example/dog.jpg')
    // Commons has the tightest match, so it leads; all three kinds are offered
    expect(found[0].source).toBe('commons')
    expect(found.map((picture) => picture.source).sort()).toEqual(['commons', 'openlibrary', 'openverse'])
    expect(found[0]).toMatchObject({
      credit: 'Jane Doe',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    })
    const openverse = found.find((picture) => picture.source === 'openverse')
    expect(openverse).toMatchObject({ credit: 'Sam Smith · flickr', license: 'BY 2.0' })
  })

  it('survives a source that fails', async () => {
    const found = await findPictures('Catan', {
      fetchImpl: async (url) => {
        if (url.includes('commons.wikimedia.org')) throw new Error('offline')
        if (url.includes('openverse.org')) return { ok: true, status: 200, json: async () => openverseBody }
        return { ok: false, status: 500, json: async () => null }
      },
    })
    expect(found.map((picture) => picture.source)).toEqual(['openverse'])
  })

  it('returns nothing when no source has anything relevant', async () => {
    const found = await findPictures('Catan', {
      fetchImpl: fakeFetch({ 'openverse.org': { results: [{ url: 'https://a/dog.jpg', title: 'A dog' }] } }),
    })
    expect(found).toEqual([])
  })

  it('keeps a bigger pool than the six it offers at once', async () => {
    const results = Array.from({ length: 9 }, (_, index) => ({
      url: `https://img.example/catan-${index}.jpg`,
      title: `Catan board game ${index}`,
      width: 800,
      height: 600,
    }))
    const fetchImpl = () => fakeFetch({ 'openverse.org': { results } })

    const shown = await findPictures('Catan', { fetchImpl: fetchImpl(), cache: false })
    expect(shown).toHaveLength(6)

    const pool = await findPicturePool('Catan', { fetchImpl: fetchImpl(), cache: false })
    expect(pool).toHaveLength(9)
  })

  it('only goes back to the sources when the cache is skipped', async () => {
    const results = [{ url: 'https://img.example/c.jpg', title: 'Catan', width: 800, height: 600 }]
    await findPicturePool('Catan', { fetchImpl: fakeFetch({ 'openverse.org': { results } }) })

    const cachedCalls: string[] = []
    await findPicturePool('Catan', { fetchImpl: fakeFetch({ 'openverse.org': { results } }, cachedCalls) })
    expect(cachedCalls).toHaveLength(0)

    const freshCalls: string[] = []
    const fresh = await findPicturePool('Catan', {
      fetchImpl: fakeFetch({ 'openverse.org': { results } }, freshCalls),
      cache: false,
    })
    expect(freshCalls).toHaveLength(3)
    expect(fresh).toHaveLength(1)
  })

  it('answers from the cache and never touches the network twice', async () => {
    const calls: string[] = []
    const first = await findPictures('Catan', {
      fetchImpl: fakeFetch({ 'commons.wikimedia.org': commonsPage('Catan', 'https://upload.example/c.jpg') }, calls),
    })
    expect(first).toHaveLength(1)

    const offline = vi.fn(async () => {
      throw new Error('should not be called')
    })
    const second = await findPictures('Catan', { fetchImpl: offline })
    expect(second.map((picture) => picture.url)).toEqual(first.map((picture) => picture.url))
    expect(offline).not.toHaveBeenCalled()
  })

  it('takes the best picture only when it is confident enough', async () => {
    const fetchImpl = fakeFetch({ 'openverse.org': { results: [{ url: 'https://a/c.jpg', title: 'Catan' }] } })

    const good = await findBestPicture('Catan', { fetchImpl, cache: false })
    expect(good?.url).toBe('https://a/c.jpg')

    const strict = await findBestPicture('Catan', { fetchImpl, minScore: 1.2, cache: false })
    expect(strict).toBeNull()
  })

  it('does nothing for an empty name', async () => {
    const calls: string[] = []
    expect(await findPictures('   ', { fetchImpl: fakeFetch({}, calls) })).toEqual([])
    expect(calls).toHaveLength(0)
  })

  it('calls the browser fetch as a plain function', async () => {
    const original = globalThis.fetch
    // Browsers throw "Illegal invocation" when fetch is called as a method.
    const strictFetch = vi.fn(function (this: unknown, url: string) {
      if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation')
      return Promise.resolve({
        ok: url.includes('commons.wikimedia.org'),
        status: 200,
        json: async () => commonsPage('Catan', 'https://upload.example/c.jpg'),
      } as Response)
    })
    globalThis.fetch = strictFetch as unknown as typeof fetch
    try {
      const found = await findPictures('Catan', { cache: false })
      expect(strictFetch).toHaveBeenCalled()
      expect(found.map((picture) => picture.url)).toEqual(['https://upload.example/c.jpg'])
    } finally {
      globalThis.fetch = original
    }
  })
})

describe('unattended fetching', () => {
  const fetchImpl = () =>
    fakeFetch({
      'commons.wikimedia.org': {
        query: {
          pages: {
            '1': {
              title: 'File:Madhuri Dixit.jpg',
              imageinfo: [{ thumburl: 'https://upload.example/actress.jpg', url: 'https://upload.example/actress.jpg', thumbwidth: 640, thumbheight: 480 }],
            },
          },
        },
      },
    })

  it('knows when a picture title starts with the item name', () => {
    expect(titleStartsWithName('Codenames Duet', 'Codenames')).toBe(true)
    expect(titleStartsWithName('Oat milk glass', 'Oat milk')).toBe(true)
    expect(titleStartsWithName('Lego Orchid', 'LEGO Orchid')).toBe(true)
    expect(titleStartsWithName('Catan', 'Catan')).toBe(true)
    expect(titleStartsWithName('Madhuri Dixit', 'Dixit')).toBe(false)
    expect(titleStartsWithName('Catanalogue', 'Catan')).toBe(false)
  })

  it('accepts a good picture that also mentions the list subject', () => {
    expect(sharesListContext('Eggs in Wingspan board game', 'Board games')).toBe(true)
    expect(sharesListContext('Madhuri Dixit', 'Board games')).toBe(false)
    expect(sharesListContext('Wingspan', undefined)).toBe(false)
  })

  it('refuses a lookalike when the name must come first', async () => {
    const loose = await findBestPicture('Dixit', { fetchImpl: fetchImpl(), cache: false })
    expect(loose?.url).toBe('https://upload.example/actress.jpg')

    const strict = await findBestPicture('Dixit', {
      fetchImpl: fetchImpl(),
      cache: false,
      requireNameAtStart: true,
    })
    expect(strict).toBeNull()

    // ...unless the list's own subject is in the picture's title too.
    const boarded = await findBestPicture('Wingspan', {
      fetchImpl: fakeFetch({
        'commons.wikimedia.org': {
          query: {
            pages: {
              '1': {
                title: 'File:Eggs in Wingspan board game.jpg',
                imageinfo: [{ thumburl: 'https://upload.example/wingspan.jpg', url: 'https://upload.example/wingspan.jpg', thumbwidth: 640, thumbheight: 480 }],
              },
            },
          },
        },
      }),
      cache: false,
      hint: 'Board games',
      requireNameAtStart: true,
    })
    expect(boarded?.url).toBe('https://upload.example/wingspan.jpg')
  })
})

describe('credits', () => {
  it('remembers who took a picture so it can be shown with the item', () => {
    rememberCredit({
      url: 'https://a/catan.jpg',
      thumb: 'https://a/catan-thumb.jpg',
      title: 'Catan',
      source: 'commons',
      credit: 'Jane Doe',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      landingUrl: 'https://commons.wikimedia.org/wiki/File:Catan.jpg',
      score: 1,
    })
    expect(creditFor('https://a/catan.jpg')).toMatchObject({ credit: 'Jane Doe', license: 'CC BY-SA 4.0' })
    expect(creditFor('https://a/something-else.jpg')).toBeNull()
    expect(creditFor(null)).toBeNull()
  })
})
