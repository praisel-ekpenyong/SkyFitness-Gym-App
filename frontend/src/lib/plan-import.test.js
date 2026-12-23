import { describe, it, expect } from 'vitest'
import { buildPlanBundle, parsePlan, mergePlan } from './plan-share.ts'
import { catalogueOf } from './catalogue.ts'
import { freshProfile } from './profile/index.ts'

const builtIns = catalogueOf([])
const BENCH = '0025'

const row = (over = {}) => ({ id: BENCH, sets: 3, reps: 8, weight: 60, ...over })
const routine = (over = {}) => ({ id: 'r1', name: 'Push', icon: 'barbell', ex: [row()], ...over })

function importFile(file, over = {}) {
  const bundle = parsePlan(JSON.stringify({ sky_plan: 1, routines: [routine()], ...file }), builtIns)
  const S = { ...freshProfile(), ...over }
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
      routines: [routine({ name: { a: 1 }, icon: 5, prog: ['linear'], ex: [row({ id: 'c1', sg: { a: 1 }, prog: 2, n: [], sets: { toString: 1 }, weight: { valueOf: 1, toString: 1 }, rest: {}, side: 'false', notes: 5 })] })],
      customEx: [{ id: 'c1', n: 'Odd', bp: 4, tg: {}, desc: 7, eq: [], sm: ['abs', 3, null] }],
    })
    expect(bundle.name).toBe('')
    expect(S.routines[0]).toMatchObject({ name: 'Shared routine', icon: 'figureStrength' })
    expect(S.routines[0]).not.toHaveProperty('prog')
    const target = S.routines[0].ex[0]
    for (const key of ['group', 'prog', 'name', 'rest', 'side', 'notes']) {
      expect(bundle.routines[0].ex[0], key).not.toHaveProperty(key)
      expect(target, key).not.toHaveProperty(key)
    }
    expect(target).toMatchObject({ sets: 3, weight: 0, reps: 8 })
    expect(S.customEx).toEqual([{ id: S.customEx[0].id, name: 'Odd', bodyPart: '', sm: ['abs'], eq: 'custom', custom: true }])
    expect(bundle.dropped).toBe(0)
  })

  it('takes the loads as they are when the unit is not text', () => {
    const { S } = importFile({ unit: 5 }, { unit: 'lb' })
    expect(S.routines[0].ex[0].weight).toBe(60)
  })

  it('keeps a custom exercise apart from the built-in whose id it claims', () => {
    const { S } = importFile({ customEx: [{ id: BENCH, n: 'Mine', bp: 'chest' }] })
    expect(S.customEx.map(c => c.name)).toEqual(['Mine'])
    expect(S.customEx[0].id).not.toBe(BENCH)
    expect(S.routines[0].ex[0].id).toBe(S.customEx[0].id)
  })

  it('imports a valid exported plan with every field intact and nothing dropped', () => {
    const target = { id: 'c1', sets: 4, reps: 10, repsMin: 8, weight: 100, side: true, prog: /** @type {const} */ ('double'), inc: 5, rest: 120, group: 'sg-1', notes: 'slow' }
    const sent = buildPlanBundle({
      ...freshProfile(),
      unit: 'kg',
      customEx: [{ id: 'c1', name: 'Fly', bodyPart: 'chest', tg: 'pectorals', sm: ['triceps'], desc: 'Slow', eq: 'custom', custom: true }],
      routines: [{ id: 'r1', name: 'Push', icon: 'barbell', prog: 'linear', ex: [target, { ...target, id: BENCH }] }],
      week: { 1: 'r1', 4: 'r1' },
    })
    const { S, bundle } = importFile(sent)
    const { id: customId, ...custom } = S.customEx[0]
    expect(custom).toEqual({ name: 'Fly', bodyPart: 'chest', tg: 'pectorals', sm: ['triceps'], desc: 'Slow', eq: 'custom', custom: true })
    expect(S.routines[0]).toMatchObject({ name: 'Push', icon: 'barbell', prog: 'linear' })
    const { id: _, ...fields } = target
    expect(S.routines[0].ex.map(({ rowId, mode, ...e }) => e)).toEqual([{ ...fields, id: customId }, { ...fields, id: BENCH }])
    expect(scheduled(S)).toEqual({ 1: 'Push', 4: 'Push' })
    expect(bundle.dropped).toBe(0)
  })

  it('still refuses a file that is not a Sky plan', () => {
    for (const file of ['[]', '5', '{"routines":[]}', '{"sky_plan":1,"routines":{}}']) {
      expect(() => parsePlan(file, builtIns), file).toThrow('this isn’t a Sky plan file')
    }
  })
})
