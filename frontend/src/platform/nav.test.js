import { afterEach, describe, expect, it, vi } from 'vitest'
import { nav, setNav, setNavGate } from './nav.js'

describe('nav gate', () => {
  let off = () => {}
  afterEach(() => { off(); off = () => {}; setNav(() => {}) })

  it('does nothing, without throwing, before any handler is registered', async () => {
    vi.resetModules()
    const fresh = await import('./nav.js')
    expect(() => fresh.nav('/home')).not.toThrow()
  })

  it('navigates immediately without a gate', () => {
    const seen = []
    setNav(to => seen.push(to))
    nav('/workout')
    expect(seen).toEqual(['/workout'])
  })

  it('routes through the gate, which may hold the navigation', () => {
    const seen = []
    const held = []
    setNav(to => seen.push(to))
    off = setNavGate(run => held.push(run))
    nav('/home')
    expect(seen).toEqual([])
    held[0]()
    expect(seen).toEqual(['/home'])
  })

  it('unregisters only its own gate', () => {
    const seen = []
    setNav(to => seen.push(to))
    const offFirst = setNavGate(run => run())
    off = setNavGate(() => {})
    offFirst()
    nav('/x')
    expect(seen).toEqual([])
    off()
    nav('/y')
    expect(seen).toEqual(['/y'])
  })
})
