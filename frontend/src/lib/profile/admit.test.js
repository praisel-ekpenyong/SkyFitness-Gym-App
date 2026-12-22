import { describe, expect, it } from 'vitest'
import { freshProfile, normalizeState } from './index.ts'

const NOW = Date.UTC(2026, 0, 5)
const admit = raw => normalizeState(raw, NOW)

describe('normalizeState (admit)', () => {
  it('returns a fresh Profile on a non-record payload instead of returning it unchanged', () => {
    for (const raw of [null, 'x', 5, []]) {
      expect(normalizeState(raw, NOW), `normalizeState(${JSON.stringify(raw)})`).toEqual(freshProfile())
    }
  })

  it('maps a legacy showRir flag onto effort and drops the flag', () => {
    const raw = { showRir: true, unit: 'lb', topW: { a: 100 }, asked: true, workouts: [{ id: 'w1', entries: [] }] }
    const sealed = admit(raw)
    expect(sealed.effort).toBe('rir')
    expect(sealed.showRir).toBeUndefined()
    expect(sealed.unit).toBe('lb')
    expect(sealed.topW).toEqual({ a: 100 })
    expect(sealed.asked).toBe(true)
    expect(sealed.workouts).toEqual([{ id: 'w1', entries: [] }])
    expect(raw.showRir).toBe(true)
  })

  it('keeps a real effort value ahead of the legacy flag', () => {
    expect(admit({ showRir: true, effort: 'rpe' }).effort).toBe('rpe')
    expect(admit({ showRir: false, effort: 'rir' }).effort).toBe('rir')
    expect(admit({ showRir: true, effort: 'none' }).effort).toBe('none')
    expect(admit({ showRir: false }).effort).toBe('none')
    expect(admit({ effort: 'nope', showRir: true }).effort).toBe('rir')
    expect(admit({}).effort).toBe('none')
  })

  it('seals the same profile when a load overlay has already written a null effort', () => {
    const overlay = stored => ({ unit: 'kg', effort: null, ...stored })
    expect(admit(overlay({ showRir: true })).effort).toBe('rir')
    expect(admit(overlay({ showRir: true, effort: undefined })).effort).toBe('rir')
    expect(admit(overlay({ showRir: false })).effort).toBe('none')
  })

  it('upgrades a legacy warm-up flag to the phase shape without touching values', () => {
    const raw = {
      unit: 'lb',
      topW: { '0025': { weight: 100 } },
      asked: true,
      workouts: [{
        id: 'w1', date: '2026-01-02', start: 2,
        entries: [{
          id: '0025', topW: 100, asked: true,
          sets: [
            { warmup: true, weight: 40, r: 5, done: true, topW: 55, asked: true },
            { weight: 60, r: 5, done: true },
          ],
        }],
      }],
    }
    const out = admit(raw)
    expect(out.workouts[0].entries[0].sets).toEqual([
      { weight: 40, r: 5, done: true, topW: 55, asked: true, phase: 'warmup' },
      { weight: 60, r: 5, done: true },
    ])
    expect(out.unit).toBe('lb')
    expect(out.topW).toEqual({ '0025': { weight: 100 } })
    expect(out.asked).toBe(true)
    expect(out.workouts[0].entries[0].topW).toBe(100)
    expect(out.workouts[0].entries[0].asked).toBe(true)
    expect(raw.workouts[0].entries[0].sets[0]).toEqual({ warmup: true, weight: 40, r: 5, done: true, topW: 55, asked: true })
  })

  it('upgrades only a boolean-true warmup flag, and an empty phase counts as none', () => {
    const out = admit({
      workouts: [{
        date: '2026-01-01', start: 1,
        entries: [{
          id: 'e',
          sets: [
            { phase: '', warmup: true, weight: 60 },
            { warmup: 1, weight: 40 },
            { warmup: true, phase: 0, weight: 20 },
          ],
        }],
      }],
    })
    expect(out.workouts[0].entries[0].sets).toEqual([
      { weight: 60, phase: 'warmup' },
      { warmup: 1, weight: 40 },
      { weight: 20, phase: 0 },
    ])
  })

  it('keeps an explicit phase authoritative and still drops the legacy flag', () => {
    const out = admit({ workouts: [{ date: '2026-01-01', start: 1, entries: [{ id: 'e', sets: [{ phase: 'work', warmup: true, weight: 60 }] }] }] })
    expect(out.workouts[0].entries[0].sets[0]).toEqual({ phase: 'work', weight: 60 })
  })

  it('upgrades the Active workout too', () => {
    const out = admit({ active: { id: 'a1', date: '2026-01-01', entries: [{ id: 'e', sets: [{ warmup: true, weight: 20 }] }] } })
    const set = out.active.entries[0].sets[0]
    expect(set.phase).toBe('warmup')
    expect(set.weight).toBe(20)
    expect(set.id).toEqual(expect.any(String))
    expect(admit(out).active.entries[0].sets[0]).toEqual(set)
  })

  it('stamps missing ids on the Active session and Routine rows, and leaves finished Workouts as stored', () => {
    const raw = {
      active: { id: 'a1', entries: [{ id: 'e', sets: [{ weight: 40, r: 5, done: false }, { id: 'keep', weight: 50, r: 5, done: false }] }] },
      routines: [{ id: 'r1', ex: [{ id: '0025', sets: 3 }, { id: '0026', sets: 2, rowId: 'row-keep' }] }],
      workouts: [{ id: 'w1', date: '2026-01-02', start: 2, entries: [{ id: 'e', sets: [{ weight: 60, r: 5, done: true }] }] }],
    }
    const out = admit(raw)
    expect(out.active.entries[0].sets[0].weight).toBe(40)
    expect(out.active.entries[0].sets[0].id).toEqual(expect.any(String))
    expect(out.active.entries[0].sets[1]).toEqual({ id: 'keep', weight: 50, r: 5, done: false })
    expect(out.routines[0].ex[0].sets).toBe(3)
    expect(out.routines[0].ex[0].rowId).toEqual(expect.any(String))
    expect(out.routines[0].ex[1].rowId).toBe('row-keep')
    expect(out.workouts[0].entries[0].sets).toEqual([{ weight: 60, r: 5, done: true }])
    const again = admit(out)
    expect(again.active.entries[0].sets[0].id).toBe(out.active.entries[0].sets[0].id)
    expect(again.routines[0].ex[0].rowId).toBe(out.routines[0].ex[0].rowId)
    expect(raw.active.entries[0].sets[0]).toEqual({ weight: 40, r: 5, done: false })
    expect(raw.routines[0].ex[0]).toEqual({ id: '0025', sets: 3 })
  })

  it('leaves a null Active entry alone while stamping the rows after it', () => {
    const out = admit({
      active: { id: 'a1', entries: [null, { id: 'e', sets: [{ weight: 40 }] }] },
    })
    expect(out.active.entries[0]).toBeNull()
    expect(out.active.entries[1].sets[0].id).toEqual(expect.any(String))
  })

  it('stamps empty and numeric ids, and leaves a null set row alone', () => {
    const out = admit({
      active: { id: 'a1', entries: [{ id: 'e', sets: [null, { id: '', weight: 40 }, { id: 5, weight: 50 }] }] },
      routines: [{ id: 'r1', ex: [{ id: '0025', rowId: '' }, { id: '0026', rowId: 7 }] }],
    })
    const sets = out.active.entries[0].sets
    expect(sets[0]).toBeNull()
    expect(sets[1].id).toEqual(expect.any(String))
    expect(sets[1].id).not.toBe('')
    expect(sets[2].id).toEqual(expect.any(String))
    expect(out.routines[0].ex[0].rowId).toEqual(expect.any(String))
    expect(out.routines[0].ex[0].rowId).not.toBe('')
    expect(out.routines[0].ex[1].rowId).toEqual(expect.any(String))
  })

  it('is idempotent', () => {
    const raw = {
      showRir: true, unit: 'kg', workouts: [{
        date: '2026-01-02', start: 2,
        entries: [{ id: 'e', sets: [{ warmup: true, weight: 40, r: 5, done: true }] }],
      }],
    }
    const once = admit(raw)
    expect(admit(once)).toEqual(once)
    expect(admit(JSON.parse(JSON.stringify(once)))).toEqual(once)
  })

})
