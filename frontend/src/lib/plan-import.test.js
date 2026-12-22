import { describe, it, expect } from 'vitest'
import { parsePlan, mergePlan } from './plan-share.ts'
import { catalogueOf } from './catalogue.ts'
import { freshProfile } from './profile/index.ts'

const builtIns = catalogueOf([])
const BENCH = '0025'

const row = (over = {}) => ({ id: BENCH, sets: 3, reps: 8, weight: 60, ...over })
const routine = (over = {}) => ({ id: 'r1', name: 'Push', icon: 'barbell', ex: [row()], ...over })

function importFile(file) {
  const bundle = parsePlan(JSON.stringify({ sky_plan: 1, routines: [routine()], ...file }), builtIns)
  const S = freshProfile()
  mergePlan(S, bundle, { schedule: true })
  return { S, bundle }
}

const scheduled = S => Object.fromEntries(Object.entries(S.week).map(([day, id]) => [day, S.routines.find(r => r.id === id)?.name]))

describe('importing a plan file with bad items', () => {
  it('drops bad routines and exercise rows, keeps the rest and counts each drop', () => {
    const { S, bundle } = importFile({
      routines: [
        null, 'junk', { name: 'No id', ex: [] }, { id: 7, ex: [] }, { id: 'no-list', ex: 'no' },
        routine({ ex: [null, {}, row({ id: 5 }), row({ id: '' }), row()] }),
      ],
    })
    expect(S.routines.map(r => r.name)).toEqual(['Push'])
    expect(S.routines[0].ex.map(e => e.id)).toEqual([BENCH])
    expect(bundle.dropped).toBe(9)
  })

  it('drops custom exercises with no id or name, and the rows that named them', () => {
    const { S, bundle } = importFile({
      customEx: [null, { id: 'c1' }, { id: 'c2', n: 9 }, { n: 'No id' }, { id: 'c3', n: 'Kept', bp: 'chest' }],
      routines: [routine({ ex: [row({ id: 'c1' }), row({ id: 'c3' })] })],
    })
    expect(S.customEx.map(c => c.name)).toEqual(['Kept'])
    expect(S.routines[0].ex.map(e => e.id)).toEqual([S.customEx[0].id])
    expect(bundle.dropped).toBe(5)
  })

  it('drops week entries that are not a weekday naming an imported routine', () => {
    const { S, bundle } = importFile({ week: { 1: 'r1', 2: 'gone', 3: 5, 4: null, 9: 'r1', monday: 'r1' } })
    expect(scheduled(S)).toEqual({ 1: 'Push' })
    expect(bundle.scheduledDays).toBe(1)
    expect(bundle.week).toEqual({ 1: 'r1' })
    expect(bundle.dropped).toBe(5)
  })

  it('reads a week or custom exercise list that is not one as empty', () => {
    const { S, bundle } = importFile({ week: ['r1'], customEx: 'junk' })
    expect(S.week).toEqual({})
    expect(S.customEx).toEqual([])
    expect(S.routines).toHaveLength(1)
    expect(bundle.dropped).toBe(0)
  })

  it('removes fields of the wrong type and keeps the item', () => {
    const { S, bundle } = importFile({
      name: { a: 1 },
      routines: [routine({ name: { a: 1 }, icon: 5, prog: ['linear'], ex: [row({ id: 'c1', sg: { a: 1 }, prog: 2, n: [], sets: { toString: 1 }, weight: { valueOf: 1, toString: 1 } })] })],
      customEx: [{ id: 'c1', n: 'Odd', bp: 4, tg: {}, desc: 7, eq: [], sm: ['abs', 3, null] }],
    })
    expect(bundle.name).toBe('')
    expect(S.routines[0]).toMatchObject({ name: 'Shared routine', icon: 'figureStrength' })
    expect(S.routines[0]).not.toHaveProperty('prog')
    const target = S.routines[0].ex[0]
    for (const key of ['group', 'prog', 'name']) expect(target, key).not.toHaveProperty(key)
    expect(target).toMatchObject({ sets: 3, weight: 0, reps: 8 })
    expect(S.customEx).toEqual([{ id: S.customEx[0].id, name: 'Odd', sm: ['abs'], eq: 'custom', custom: true }])
    expect(bundle.dropped).toBe(0)
  })

  it('takes the loads as they are when the unit is not text', () => {
    const { S } = importFile({ unit: 5 })
    expect(S.routines[0].ex[0].weight).toBe(60)
  })

  it('keeps a custom exercise apart from the built-in whose id it claims', () => {
    const { S } = importFile({ customEx: [{ id: BENCH, n: 'Mine', bp: 'chest' }] })
    expect(S.customEx.map(c => c.name)).toEqual(['Mine'])
    expect(S.routines[0].ex[0].id).toBe(S.customEx[0].id)
  })

  it('still refuses a file that is not a Sky plan', () => {
    for (const file of ['[]', '5', '{"routines":[]}', '{"sky_plan":1,"routines":{}}']) {
      expect(() => parsePlan(file, builtIns), file).toThrow('this isn’t a Sky plan file')
    }
  })
})
