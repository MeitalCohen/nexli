import { parseHash } from '../src/lib/router'
import { describe, expect, it } from 'vitest'

describe('parseHash', () => {
  it('maps the home routes', () => {
    expect(parseHash('')).toEqual({ name: 'home' })
    expect(parseHash('#')).toEqual({ name: 'home' })
    expect(parseHash('#/')).toEqual({ name: 'home' })
    expect(parseHash('#/unknown')).toEqual({ name: 'home' })
  })

  it('reads a list id', () => {
    expect(parseHash('#/list/abc-123')).toEqual({ name: 'list', id: 'abc-123' })
    expect(parseHash('#/list/a%20b')).toEqual({ name: 'list', id: 'a b' })
  })

  it('reads a share token', () => {
    expect(parseHash('#/s/33333333-3333-4333-8333-333333333333')).toEqual({
      name: 'share',
      token: '33333333-3333-4333-8333-333333333333',
    })
  })

  it('keeps the whole snapshot payload, including slashes', () => {
    expect(parseHash('#/p/zABC_-def')).toEqual({ name: 'snapshot', payload: 'zABC_-def' })
    expect(parseHash('#/p/a/b/c')).toEqual({ name: 'snapshot', payload: 'a/b/c' })
  })

  it('reads the archive and auth pages', () => {
    expect(parseHash('#/archive')).toEqual({ name: 'archive' })
    expect(parseHash('#/auth')).toEqual({ name: 'auth' })
  })

  it('does not match a route without an id', () => {
    expect(parseHash('#/list')).toEqual({ name: 'home' })
    expect(parseHash('#/s/')).toEqual({ name: 'home' })
    expect(parseHash('#/p')).toEqual({ name: 'home' })
  })
})
