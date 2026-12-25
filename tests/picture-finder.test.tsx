// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PictureFinder } from '../src/components/PictureFinder'
import { findPicturePool, type PictureCandidate } from '../src/lib/picture-search'

vi.mock('../src/lib/picture-search', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/picture-search')>()
  return { ...actual, findPicturePool: vi.fn() }
})

const mockedFind = vi.mocked(findPicturePool)

function picture(n: number, source: PictureCandidate['source'] = 'openverse'): PictureCandidate {
  return {
    url: `https://example.com/picture-${n}.jpg`,
    thumb: `https://example.com/thumb-${n}.jpg`,
    title: `Picture ${n}`,
    source,
    credit: `Photographer ${n}`,
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    landingUrl: `https://example.com/page-${n}`,
    score: 1,
  }
}

/** Let the 450ms debounce fire and the search promise settle. */
async function finishSearch() {
  await act(async () => {
    vi.advanceTimersByTime(450)
    await Promise.resolve()
    await Promise.resolve()
  })
}

async function click(element: HTMLElement) {
  await act(async () => {
    fireEvent.click(element)
    await Promise.resolve()
    await Promise.resolve()
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  mockedFind.mockReset()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('PictureFinder', () => {
  it('asks for a name before searching and disables refresh', () => {
    render(<PictureFinder title="   " onPick={vi.fn()} />)

    expect(screen.getByText('Name the item first, then we can look.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Refresh/ })).toBeDisabled()
    expect(mockedFind).not.toHaveBeenCalled()
  })

  it('waits for a pause in typing, then shows candidates', async () => {
    mockedFind.mockResolvedValue([picture(1), picture(2, 'commons')])
    const onPick = vi.fn()
    render(<PictureFinder title="Catan" hint="Board games" onPick={onPick} />)

    expect(screen.getByText('Looking for pictures…')).toBeInTheDocument()
    expect(mockedFind).not.toHaveBeenCalled()

    await finishSearch()

    expect(mockedFind).toHaveBeenCalledWith('Catan', { hint: 'Board games' })
    expect(screen.getByText('Pictures we found')).toBeInTheDocument()
    expect(screen.getByText('Showing 1–2 of 2 from Openverse, Wikimedia Commons and Open Library.')).toBeInTheDocument()

    const pick = screen.getByRole('button', { name: 'Use the picture from Wikimedia Commons' })
    await click(pick)
    expect(onPick).toHaveBeenCalledWith(picture(2, 'commons'))
  })

  it('says so when nothing matches', async () => {
    mockedFind.mockResolvedValue([])
    render(<PictureFinder title="NoSuchThing" onPick={vi.fn()} />)

    await finishSearch()

    expect(screen.getByText('Nothing matched “NoSuchThing”. A more specific name helps, or paste a link below.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Use the picture from/ })).not.toBeInTheDocument()
  })

  it('shows six at a time and pages through a longer pool without asking again', async () => {
    mockedFind.mockResolvedValue(Array.from({ length: 8 }, (_, index) => picture(index + 1)))
    render(<PictureFinder title="Tent" onPick={vi.fn()} />)
    await finishSearch()

    expect(screen.getAllByRole('button', { name: /Use the picture from/ })).toHaveLength(6)

    await click(screen.getByRole('button', { name: /Refresh/ }))

    expect(mockedFind).toHaveBeenCalledTimes(1)
    expect(screen.getAllByRole('button', { name: /Use the picture from/ })).toHaveLength(2)
    expect(screen.getByText('Showing 7–8 of 8 from Openverse, Wikimedia Commons and Open Library.')).toBeInTheDocument()
  })

  it('asks the sources again once the pool is used up, skipping duplicates', async () => {
    mockedFind
      .mockResolvedValueOnce([picture(1), picture(2)])
      .mockResolvedValueOnce([picture(2), picture(3)])
    render(<PictureFinder title="Tent" onPick={vi.fn()} />)
    await finishSearch()
    expect(screen.getAllByRole('button', { name: /Use the picture from/ })).toHaveLength(2)

    await click(screen.getByRole('button', { name: /Refresh/ }))

    expect(mockedFind).toHaveBeenLastCalledWith('Tent', { hint: undefined, cache: false })
    expect(screen.getAllByRole('button', { name: /Use the picture from/ })).toHaveLength(1)
    expect(screen.getByText('Showing 3–3 of 3 from Openverse, Wikimedia Commons and Open Library.')).toBeInTheDocument()
  })

  it('stops refreshing when the sources have nothing new', async () => {
    mockedFind.mockResolvedValueOnce([picture(1)]).mockResolvedValueOnce([picture(1)])
    render(<PictureFinder title="Tent" onPick={vi.fn()} />)
    await finishSearch()

    await click(screen.getByRole('button', { name: /Refresh/ }))

    expect(screen.getByText('That is every picture we found — a more specific name may help, or paste a link.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Refresh/ })).toBeDisabled()
  })

  it('does not update after the dialog closes', async () => {
    let resolveSearch: (pictures: PictureCandidate[]) => void = () => {}
    mockedFind.mockReturnValue(
      new Promise<PictureCandidate[]>((resolve) => {
        resolveSearch = resolve
      }),
    )
    const { unmount } = render(<PictureFinder title="Tent" onPick={vi.fn()} />)
    await finishSearch()
    unmount()

    await act(async () => {
      resolveSearch([picture(1)])
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(screen.queryByText('Pictures we found')).not.toBeInTheDocument()
  })
})
