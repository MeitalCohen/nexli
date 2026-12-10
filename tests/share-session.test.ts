// @vitest-environment jsdom
import {
  clearShareSession,
  getShareSession,
  setShareSession,
} from '../src/lib/share-session'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('share sessions', () => {
  it('stores a session per share token', () => {
    setShareSession('token-a', 'session-a')
    setShareSession('token-b', 'session-b')
    expect(getShareSession('token-a')).toBe('session-a')
    expect(getShareSession('token-b')).toBe('session-b')
    expect(getShareSession('token-c')).toBeNull()
  })

  it('clears only the session it is given', () => {
    setShareSession('token-a', 'session-a')
    setShareSession('token-b', 'session-b')
    clearShareSession('token-a')
    expect(getShareSession('token-a')).toBeNull()
    expect(getShareSession('token-b')).toBe('session-b')
  })

  it('carries a session over from the app’s previous name', () => {
    localStorage.setItem('tally.share.token-a', 'legacy-session')
    expect(getShareSession('token-a')).toBe('legacy-session')
    expect(localStorage.getItem('nexli.share.token-a')).toBe('legacy-session')
    expect(localStorage.getItem('tally.share.token-a')).toBeNull()
  })

  it('removes the legacy key when a session is set or cleared', () => {
    localStorage.setItem('tally.share.token-a', 'legacy-session')
    setShareSession('token-a', 'new-session')
    expect(localStorage.getItem('tally.share.token-a')).toBeNull()
    expect(getShareSession('token-a')).toBe('new-session')

    localStorage.setItem('tally.share.token-b', 'legacy-b')
    clearShareSession('token-b')
    expect(localStorage.getItem('tally.share.token-b')).toBeNull()
  })

  it('survives storage being unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('denied')
    })

    expect(getShareSession('token-a')).toBeNull()
    expect(() => setShareSession('token-a', 'session-a')).not.toThrow()
    expect(() => clearShareSession('token-a')).not.toThrow()
  })
})
