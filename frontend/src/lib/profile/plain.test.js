import { describe, it, expect, vi } from 'vitest'
import { isRecord, cloneProfile } from './plain.ts'

describe('isRecord', () => {
  it('accepts plain objects only', () => {
    expect(isRecord({})).toBe(true)
    for (const v of [null, undefined, [], 'x', 0, false]) expect(isRecord(v)).toBe(false)
    expect(isRecord(() => 1)).toBe(false)
  })
})

describe('cloneProfile', () => {
  it('copies deeply', () => {
    const o = { a: [{ b: 1 }] }
    const c = cloneProfile(o)
    expect(c).toEqual(o)
    expect(c.a).not.toBe(o.a)
  })
  it('keeps values JSON cannot carry when structuredClone is available', () => {
    const o = { when: new Date(2026, 0, 5, 12), missing: undefined }
    const c = cloneProfile(o)
    expect(c.when).toBeInstanceOf(Date)
    expect(c.when.getTime()).toBe(o.when.getTime())
    expect(c.when).not.toBe(o.when)
    expect(Object.hasOwn(c, 'missing')).toBe(true)
  })
  it('falls back to JSON when structuredClone throws', () => {
    vi.stubGlobal('structuredClone', () => { throw new Error('DataCloneError') })
    try {
      expect(cloneProfile({ a: 1, f: () => 1 })).toEqual({ a: 1 })
    } finally { vi.unstubAllGlobals() }
  })
})
