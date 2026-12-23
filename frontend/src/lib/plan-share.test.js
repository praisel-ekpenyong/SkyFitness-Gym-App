import { describe, it, expect } from 'vitest'
import { buildPlanBundle, parsePlan, mergePlan, planPrintData } from './plan-share.ts'
import { EXDB } from './exercises.ts'
import { cleanTarget } from './target-config.ts'
import { actRoutine } from './routines.ts'
import { catalogueOf } from './catalogue.ts'
import { SCHEMA_VERSION } from './profile/index.ts'

const builtIns = catalogueOf([])

const BARBELL_BENCH = EXDB.find(e => e.bodyPart === 'chest' && e.eq === 'barbell')?.id || '0025'
const PUSH_UP = EXDB.find(e => e.eq === 'body weight')?.id || '0047'
const CARDIO = EXDB.find(e => e.bodyPart === 'cardio')?.id || '2330'

describe('plan-share engine', () => {
  describe('buildPlanBundle', () => {
    const every = {
      sets: 3, reps: 8, repsMin: 6, repsMax: 12, side: true, weight: 20, sec: 30, min: 15, speed: 9,
      prog: 'double', inc: 5, bodyweight: true, rest: 90, group: 'sg-1', notes: 'slow',
      rowId: 'row-1', name: 'Shown',
    }
    const exported = target => buildPlanBundle({ routines: [{ id: 'r1', name: 'A', ex: [target] }] }).routines[0].ex[0]
    const common = { sets: 3, bodyweight: true, rest: 90, sg: 'sg-1', notes: 'slow' }

    it('exports only what a reps Target carries', () => {
      expect(exported({ ...every, id: BARBELL_BENCH, mode: 'reps' })).toEqual({
        ...common, id: BARBELL_BENCH, reps: 8, repsMin: 6, repsMax: 12, side: true, weight: 20, prog: 'double', inc: 5,
      })
    })

    it('exports only what a timed Target carries', () => {
      expect(exported({ ...every, id: BARBELL_BENCH, mode: 'time' })).toEqual({
        ...common, id: BARBELL_BENCH, mode: 'time', sec: 30, weight: 20, prog: 'double', inc: 5,
      })
    })

    it('exports only what a cardio Target carries', () => {
      expect(exported({ ...every, id: CARDIO, mode: 'cardio', bodyweight: false })).toEqual({ ...common, bodyweight: false, id: CARDIO, min: 15, speed: 9 })
    })

    it('creates a sanitized plan bundle with referenced customs and ordered week schedule', () => {
      const S = {
        schemaVersion: SCHEMA_VERSION,
        routines: [
          {
            id: 'r1',
            name: 'Push Day',
            icon: 'chest',
            prog: 'linear',
            ex: [
              { id: BARBELL_BENCH, sets: 3, reps: 10, weight: 60, prog: 'linear', inc: 2.5 },
              { id: 'custom-1', sets: 3, sec: 45, mode: 'time', group: 'sg-1' },
              { id: PUSH_UP, sets: 3, reps: 16, side: true, bodyweight: true },
            ],
          },
        ],
        customEx: [
          { id: 'custom-1', name: 'Special Plank', bodyPart: 'waist', tg: 'abs', sm: ['obliques'], desc: 'Hold tight', eq: 'custom', custom: true },
          { id: 'custom-unreferenced', name: 'Ignored', bodyPart: 'legs' },
        ],
        week: {
          1: 'r1',
          3: 'r1',
        },
      }

      const bundle = buildPlanBundle(S, 'My PPL Plan')
      expect(bundle.sky_plan).toBe(1)
      expect(bundle.name).toBe('My PPL Plan')
      expect(bundle.routines.length).toBe(1)
      expect(bundle.routines[0].name).toBe('Push Day')
      expect(bundle.routines[0].icon).toBe('chest')
      expect(bundle.routines[0]).not.toHaveProperty('emoji')
      expect(bundle.routines[0].ex[1].mode).toBe('time')
      expect(bundle.routines[0].ex[1].sec).toBe(45)
      expect(bundle.routines[0].ex[2].side).toBe(true)

      expect(bundle.customEx.length).toBe(1)
      expect(bundle.customEx[0].id).toBe('custom-1')
      expect(bundle.customEx[0]).toMatchObject({ n: 'Special Plank', bp: 'waist' })
      expect(bundle.customEx[0]).not.toHaveProperty('name')
      expect(bundle.customEx[0].tg).toBe('abs')
      expect(bundle.customEx[0].sm).toEqual(['obliques'])

      expect(bundle.week).toEqual({ 1: 'r1', 3: 'r1' })
    })

    it('excludes favorites array from the exported shareable plan bundle payload', () => {
      const S = {
        schemaVersion: SCHEMA_VERSION,
        routines: [
          {
            id: 'r1',
            name: 'Push Day',
            ex: [{ id: BARBELL_BENCH, sets: 3, reps: 10, weight: 60 }],
          },
        ],
        customEx: [],
        week: { 1: 'r1' },
        favorites: [BARBELL_BENCH, 'custom-1', '0047'],
      }

      const bundle = buildPlanBundle(S, 'Favorites-Excluded Plan')
      expect(bundle.favorites).toBeUndefined()
      expect(Object.keys(bundle).sort()).toEqual([
        'customEx',
        'exported',
        'name',
        'routines',
        'sky_plan',
        'unit',
        'week',
      ])
    })

    it('coerces string secondary muscles to array so single-sm customs survive export', () => {
      const S = {
        schemaVersion: SCHEMA_VERSION,
        routines: [{ id: 'r1', name: 'Back Day', ex: [{ id: 'custom-str', sets: 3, reps: 10 }] }],
        customEx: [
          { id: 'custom-str', name: 'String Sm Lift', bodyPart: 'back', tg: 'lats', sm: 'upper-back', eq: 'custom', custom: true },
          { id: 'custom-arr', name: 'Array Sm Lift', bodyPart: 'back', tg: 'upper-back', sm: ['lats'], eq: 'custom', custom: true },
          { id: 'custom-empty', name: 'No Sm Lift', bodyPart: 'chest', sm: '', eq: 'custom', custom: true },
        ],
        week: { 1: 'r1' },
      }
      const S2 = {
        routines: [{ id: 'r1', name: 'All Customs', ex: [{ id: 'custom-str', sets: 3 }, { id: 'custom-arr', sets: 3 }, { id: 'custom-empty', sets: 3 }] }],
        customEx: S.customEx,
        week: { 1: 'r1' },
      }
      const bundle = buildPlanBundle(S2, 'Array Coercion Plan')
      const str = bundle.customEx.find(c => c.id === 'custom-str')
      const arr = bundle.customEx.find(c => c.id === 'custom-arr')
      const emp = bundle.customEx.find(c => c.id === 'custom-empty')
      expect(str.sm).toEqual(['upper-back'])
      expect(arr.sm).toEqual(['lats'])
      expect(emp.sm).toBeUndefined()
    })

    it('preserves notes on routine exercises when non-empty, trimming and capping at 500 chars', () => {
      const longNote = 'A'.repeat(600)
      const S = {
        schemaVersion: SCHEMA_VERSION,
        routines: [
          {
            id: 'r1',
            name: 'Legs',
            ex: [
              { id: BARBELL_BENCH, sets: 3, reps: 5, notes: '  Seat height 4, pin 7  ' },
              { id: PUSH_UP, sets: 3, reps: 10, notes: longNote },
              { id: CARDIO, sets: 1, min: 20, notes: '   ' },
            ],
          },
        ],
        customEx: [],
        week: {},
      }
      const bundle = buildPlanBundle(S, 'Notes Plan')
      expect(bundle.routines[0].ex[0].notes).toBe('Seat height 4, pin 7')
      expect(bundle.routines[0].ex[1].notes).toBe('A'.repeat(500))
      expect(bundle.routines[0].ex[2].notes).toBeUndefined()
    })
  })

  describe('Rest duration', () => {
    it('carries an exercise\'s Rest duration through a plan file and into the importing Profile', () => {
      const S = { schemaVersion: SCHEMA_VERSION, routines: [{ id: 'r1', name: 'Push Day', ex: [
        { id: BARBELL_BENCH, sets: 3, reps: 5, weight: 100, rest: 180 },
        { id: PUSH_UP, sets: 3, reps: 12, rest: 0 },
        { id: CARDIO, sets: 1, min: 20, speed: 8 },
      ] }], week: { 1: 'r1' }, customEx: [] }
      const bundle = buildPlanBundle(S, 'Rest plan')
      expect(bundle.routines[0].ex.map(e => e.rest)).toEqual([180, undefined, undefined])
      expect(bundle.routines[0].ex[1]).not.toHaveProperty('rest')

      const into = { schemaVersion: SCHEMA_VERSION, routines: [], week: {}, customEx: [] }
      mergePlan(into, parsePlan(JSON.stringify(bundle), builtIns))
      expect(into.routines[0].ex.map(e => e.rest)).toEqual([180, undefined, undefined])
    })
  })

  describe('parsePlan', () => {
    it('throws error when importing malformed data or wrong format', () => {
      expect(() => parsePlan(null, builtIns)).toThrow(/Sky plan file/)
      expect(() => parsePlan('{"foo": 123}', builtIns)).toThrow(/Sky plan file/)
      expect(() => parsePlan({ sky_plan: 1, routines: 'not-an-array' }, builtIns)).toThrow(/Sky plan file/)
    })

    it('reads the stored key names of a Plan file as in-memory names', () => {
      const parsed = parsePlan({
        sky_plan: 1,
        routines: [{ id: 'r1', name: 'A', ex: [{ id: BARBELL_BENCH, sets: 3, sg: 'sg-1' }, { id: 'c1', sets: 3, sg: 'sg-1' }] }],
        customEx: [{ id: 'c1', n: 'Cable fly', bp: 'chest' }],
      }, builtIns)
      expect(parsed.routines[0].ex.map(e => e.group)).toEqual(['sg-1', 'sg-1'])
      expect(parsed.customEx[0]).toMatchObject({ name: 'Cable fly', bodyPart: 'chest' })
    })

    it('filters out unresolvable exercise IDs and records dropped count', () => {
      const raw = JSON.stringify({
        sky_plan: 1,
        name: 'Shared Routine',
        routines: [
          {
            id: 'r-foreign',
            name: 'Chest & Arms',
            ex: [
              { id: BARBELL_BENCH, sets: 3, reps: 8 },
              { id: 'missing-nonexistent-id', sets: 3, reps: 10 },
              { id: 'custom-foreign', sets: 3, reps: 12 },
            ],
          },
        ],
        customEx: [
          { id: 'custom-foreign', n: 'Foreign Custom', bp: 'arms' },
        ],
        week: { 1: 'r-foreign' },
      })

      const parsed = parsePlan(raw, builtIns)
      expect(parsed.name).toBe('Shared Routine')
      expect(parsed.dropped).toBe(1)
      expect(parsed.routineCount).toBe(1)
      expect(parsed.exerciseCount).toBe(2)
      expect(parsed.scheduledDays).toBe(1)
      expect(parsed.routines[0].ex.map(e => e.id)).toEqual([BARBELL_BENCH, 'custom-foreign'])
    })
  })

  describe('mergePlan', () => {
    it('merges routines with fresh IDs and deduplicates identical custom exercises', () => {
      const state = {
        schemaVersion: SCHEMA_VERSION,
        routines: [{ id: 'existing-r1', name: 'Existing Routine', ex: [] }],
        customEx: [{ id: 'existing-c1', name: 'Plate Pinch', bodyPart: 'forearms' }],
        week: { 1: 'existing-r1' },
      }

      const bundle = {
        name: 'Friend Plan',
        routines: [
          {
            id: 'foreign-r1',
            name: 'Grip Strength',
            ex: [
              { id: 'foreign-c1', sets: 3, reps: 10 },
              { id: 'foreign-c2', sets: 3, reps: 10 },
            ],
          },
        ],
        customEx: [
          { id: 'foreign-c1', name: 'plate pinch', bodyPart: 'forearms' },
          { id: 'foreign-c2', name: 'Towel Pull Up', bodyPart: 'back', tg: 'upper-back', sm: ['forearm', 'biceps'] },
        ],
        week: { 2: 'foreign-r1' },
      }

      const res = mergePlan(state, bundle, { schedule: false })
      expect(res.routines).toBe(1)
      expect(state.routines.length).toBe(2)
      expect(state.routines[1].id).not.toBe('foreign-r1')
      expect(state.routines[1].name).toBe('Grip Strength')

      expect(state.customEx.length).toBe(2)
      const addedCustom = state.customEx.find(c => c.name === 'Towel Pull Up')
      expect(addedCustom).toBeDefined()
      expect(addedCustom.tg).toBe('upper-back')
      expect(addedCustom.sm).toEqual(['forearm', 'biceps'])

      expect(state.routines[1].ex[0].id).toBe('existing-c1')
      expect(state.routines[1].ex[1].id).toBe(addedCustom.id)

      expect(state.week).toEqual({ 1: 'existing-r1' })
    })

    it('replaces weekly schedule when schedule: true is requested', () => {
      const state = {
        schemaVersion: SCHEMA_VERSION,
        routines: [{ id: 'r0', name: 'My Leg Day', ex: [] }],
        customEx: [],
        week: { 1: 'r0', 2: 'r0' },
      }

      const bundle = {
        name: 'New Schedule',
        routines: [{ id: 'foreign-r1', name: 'Full Body', ex: [] }],
        customEx: [],
        week: { 3: 'foreign-r1', 5: 'foreign-r1' },
      }

      mergePlan(state, bundle, { schedule: true })
      const newRoutineId = state.routines.find(r => r.name === 'Full Body').id
      expect(state.week).toEqual({ 3: newRoutineId, 5: newRoutineId })
    })

    it('preserves existing favorites in receiver state untouched', () => {
      const state = {
        schemaVersion: SCHEMA_VERSION,
        routines: [{ id: 'r0', name: 'My Leg Day', ex: [] }],
        customEx: [],
        week: { 1: 'r0' },
        favorites: ['0025', '0047'],
      }

      const bundle = {
        name: 'Friend Plan',
        routines: [{ id: 'foreign-r1', name: 'Full Body', ex: [] }],
        customEx: [],
        week: { 3: 'foreign-r1' },
      }

      mergePlan(state, bundle, { schedule: false })
      expect(state.favorites).toEqual(['0025', '0047'])
    })

    it('coerces string secondary muscles to array on import merge', () => {
      const state = { schemaVersion: SCHEMA_VERSION, routines: [], customEx: [], week: {} }
      const bundle = {
        name: 'String Sm Import',
        routines: [{ id: 'foreign-r1', name: 'Imported', ex: [{ id: 'foreign-c1', sets: 3, reps: 10 }] }],
        customEx: [{ id: 'foreign-c1', name: 'String Sm Import', bodyPart: 'back', tg: 'lats', sm: 'upper-back' }],
        week: { 1: 'foreign-r1' },
      }
      mergePlan(state, bundle, { schedule: false })
      expect(state.customEx).toHaveLength(1)
      expect(state.customEx[0].sm).toEqual(['upper-back'])
      const state2 = { schemaVersion: SCHEMA_VERSION, routines: [], customEx: [], week: {} }
      const bundle2 = {
        name: 'Array Sm Import',
        routines: [{ id: 'foreign-r1', name: 'Imported', ex: [{ id: 'foreign-c2', sets: 3 }] }],
        customEx: [{ id: 'foreign-c2', name: 'Array Sm Import', bodyPart: 'back', tg: 'upper-back', sm: ['lats', 'biceps'] }],
        week: {},
      }
      mergePlan(state2, bundle2, { schedule: false })
      expect(state2.customEx[0].sm).toEqual(['lats', 'biceps'])
    })

    it('builds imported rows the way a hand-built Routine row is built, keeping name, glyph and progression', () => {
      const state = { schemaVersion: SCHEMA_VERSION, unit: 'kg', routines: [], customEx: [], week: {} }
      const bundle = {
        unit: 'kg',
        routines: [{ id: 'r1', name: 'Pull', icon: 'pullup', prog: 'double', ex: [{ id: '0027', sets: 4, reps: 8 }, { id: '0031', sets: 3 }] }],
        week: {},
        customEx: [],
      }
      mergePlan(state, bundle)
      const [routine] = state.routines
      expect(routine).toMatchObject({ name: 'Pull', icon: 'pullup', prog: 'double' })
      expect(routine).not.toHaveProperty('emoji')
      const handBuilt = { schemaVersion: SCHEMA_VERSION, routines: [{ id: 'h', name: 'H', ex: [] }] }
      bundle.routines[0].ex.forEach(({ id, ...target }) => actRoutine(handBuilt, { type: 'addExercise', routineId: 'h', exId: id, target: cleanTarget({ ...target, id }, 'reps', builtIns, bundle.routines[0]) }))
      const withoutRowId = ex => ex.map(({ rowId, ...rest }) => rest)
      expect(withoutRowId(routine.ex)).toEqual(withoutRowId(handBuilt.routines[0].ex))
      expect(routine.ex.every(e => typeof e.rowId === 'string' && e.rowId)).toBe(true)
    })

    it('imports legacy plan files that carry emoji instead of icon, and prefers icon when both exist', () => {
      const legacyBundle = parsePlan({
        sky_plan: 1,
        routines: [
          { id: 'r1', name: 'Legacy', emoji: 'pullup', ex: [{ id: BARBELL_BENCH, sets: 3, reps: 8 }] },
          { id: 'r2', name: 'Both', icon: 'barbell', emoji: 'pullup', ex: [{ id: BARBELL_BENCH, sets: 3, reps: 8 }] },
        ],
      }, builtIns)
      expect(legacyBundle.routines[0].icon).toBe('pullup')
      expect(legacyBundle.routines[0]).not.toHaveProperty('emoji')
      expect(legacyBundle.routines[1].icon).toBe('barbell')
      expect(legacyBundle.routines[1]).not.toHaveProperty('emoji')

      const state = { schemaVersion: SCHEMA_VERSION, routines: [], customEx: [], week: {} }
      mergePlan(state, legacyBundle)
      expect(state.routines[0]).toMatchObject({ name: 'Legacy', icon: 'pullup' })
      expect(state.routines[0]).not.toHaveProperty('emoji')
      expect(state.routines[1]).toMatchObject({ name: 'Both', icon: 'barbell' })
      expect(state.routines[1]).not.toHaveProperty('emoji')
    })

    it('cleans imported Targets the way the exercise-config sheet does', () => {
      const state = { schemaVersion: SCHEMA_VERSION, routines: [], customEx: [], week: {} }
      const ex = [{ id: PUSH_UP, sets: 3, reps: 9, side: true, prog: 'double', repsMin: 40, repsMax: 4 }]
      mergePlan(state, { unit: null, routines: [{ id: 'r1', name: 'X', ex }], week: {}, customEx: [] })
      expect(state.routines[0].ex[0]).toMatchObject({ reps: 10, repsMin: 10, repsMax: 10 })
    })

    it('round-trips routine exercise notes across buildPlanBundle, parsePlan, and mergePlan', () => {
      const original = {
        routines: [
          {
            id: 'r1',
            name: 'Push Routine',
            ex: [
              { id: BARBELL_BENCH, sets: 4, reps: 8, notes: 'Elbows 45 degrees, pause 1s' },
              { id: PUSH_UP, sets: 3, reps: 15 },
            ],
          },
        ],
        customEx: [],
        week: {},
      }

      const bundle = buildPlanBundle(original, 'Shared Plan')
      const parsed = parsePlan(JSON.stringify(bundle), builtIns)
      const targetState = { schemaVersion: SCHEMA_VERSION, routines: [], customEx: [], week: {} }
      mergePlan(targetState, parsed)

      expect(targetState.routines[0].ex[0].notes).toBe('Elbows 45 degrees, pause 1s')
      expect(targetState.routines[0].ex[1].notes).toBeUndefined()
    })
  })

  describe('the unit a plan file carries (ADR 0031)', () => {
    const lbPlan = {
      unit: 'lb',
      routines: [{ id: 'r1', name: 'Push', ex: [
        { id: BARBELL_BENCH, sets: 3, reps: 5, weight: 135, inc: 5 },
        { id: 'plank', sets: 3, mode: 'time', sec: 45, weight: 10, inc: 5 },
      ] }],
      week: {},
      customEx: [],
    }

    it('writes the exporting Profile unit into the file, kg when unset', () => {
      expect(buildPlanBundle({ unit: 'lb', routines: [] }).unit).toBe('lb')
      expect(buildPlanBundle({ routines: [] }).unit).toBe('kg')
    })

    it('reads the unit back, and none from an older file', () => {
      expect(parsePlan({ sky_plan: 1, unit: 'lb', routines: [] }, builtIns).unit).toBe('lb')
      expect(parsePlan({ sky_plan: 1, routines: [] }, builtIns).unit).toBe(null)
    })

    it('converts the loads into the importing Profile unit; a time step stays seconds', () => {
      const state = { schemaVersion: SCHEMA_VERSION, unit: 'kg', routines: [], customEx: [], week: {} }
      mergePlan(state, lbPlan)
      expect(state.routines[0].ex.map(({ rowId, ...rest }) => rest)).toEqual([
        { id: BARBELL_BENCH, sets: 3, reps: 5, weight: 61.2, inc: 2.5, mode: 'reps' },
        { id: 'plank', sets: 3, mode: 'time', sec: 45, weight: 4.5, inc: 5 },
      ])
      expect(state.routines[0].ex.every(e => typeof e.rowId === 'string' && e.rowId)).toBe(true)
    })

    it('imports a file without a unit as it is', () => {
      const state = { schemaVersion: SCHEMA_VERSION, unit: 'kg', routines: [], customEx: [], week: {} }
      mergePlan(state, { ...lbPlan, unit: null })
      expect(state.routines[0].ex[0].weight).toBe(135)
    })
  })

  describe('planPrintData', () => {
    it('lists the week Monday first and groups a Superset into one group', () => {
      const S = {
        schemaVersion: SCHEMA_VERSION,
        unit: 'kg',
        routines: [
          {
            id: 'r1',
            name: 'Chest & Back Superset',
            ex: [
              { id: BARBELL_BENCH, sets: 3, reps: 10, weight: 80, group: 'sg-1' },
              { id: PUSH_UP, sets: 3, reps: 16, side: true, group: 'sg-1' },
              { id: CARDIO, sets: 1, min: 20, speed: 10 },
              { id: 'gone', sets: 1, reps: 5 },
            ],
          },
          { id: 'r2', name: 'Empty', ex: [] },
        ],
        week: { 1: 'r1', 0: 'r1' },
      }

      const plan = planPrintData(S, 'Alex')
      expect(plan.owner).toBe('Alex')
      expect(plan.week.map(d => d.day)).toEqual(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'])
      expect(plan.week.map(d => d.routine)).toEqual(['Chest & Back Superset', null, null, null, null, null, 'Chest & Back Superset'])
      expect(plan.routines).toHaveLength(1)
      const [r] = plan.routines
      expect(r.groups.map(g => g.length)).toEqual([2, 1, 1])
      expect(r.groups[1][0]).toEqual({ name: builtIns.get(CARDIO).name, part: '', line: '20 min @ 10 km/h' })
      expect(r.groups[2][0].name).toBe('Unknown exercise')
    })

    it('has no byline owner and no routines for an empty Profile', () => {
      expect(planPrintData({ routines: [] })).toMatchObject({ owner: '', routines: [] })
    })
  })
})

describe('plan files from a sparse or damaged Profile and file', () => {
  const exported = (target, S = {}) => buildPlanBundle({ ...S, routines: [{ id: 'r1', name: 'A', ex: [target] }] }).routines[0].ex[0]
  const asFile = (over = {}) => ({ sky_plan: 1, routines: [{ id: 'r1', name: 'A', ex: [{ id: BARBELL_BENCH, sets: 3, reps: 8 }] }], ...over })

  it('leaves empty fields out of an exported Target', () => {
    const out = exported({ id: BARBELL_BENCH, sets: 3, reps: 8, weight: 0, prog: '', inc: 0, group: '', notes: '   ', bodyweight: false })
    for (const key of ['weight', 'prog', 'inc', 'group', 'notes', 'bodyweight']) expect(out, key).not.toHaveProperty(key)
  })

  it('leaves out a bodyweight flag that matches the exercise’s own', () => {
    expect(exported({ id: PUSH_UP, sets: 3, reps: 8, bodyweight: true })).not.toHaveProperty('bodyweight')
  })

  it('leaves empty fields out of an exported custom exercise', () => {
    const bundle = buildPlanBundle({
      routines: [{ id: 'r1', name: 'A', ex: [{ id: 'c1', sets: 3, reps: 8 }] }],
      customEx: [{ id: 'c1', name: 'Odd', bodyPart: 'waist', tg: '', desc: '' }],
    })
    expect(Object.keys(bundle.customEx[0])).not.toContain('tg')
    expect(Object.keys(bundle.customEx[0])).not.toContain('desc')
  })

  it('refuses a file that is null, or has no routine list', () => {
    expect(() => parsePlan('null', builtIns)).toThrow('this isn’t a Sky plan file')
    expect(() => parsePlan({ sky_plan: 1 }, builtIns)).toThrow('this isn’t a Sky plan file')
  })

  it('reads a file with no custom exercises, no week and no name', () => {
    const parsed = parsePlan(asFile(), builtIns)
    expect(parsed).toMatchObject({ name: '', customEx: [], week: {}, scheduledDays: 0, routineCount: 1 })
  })

  it('reads the week back as the file holds it, and a numeric name as text', () => {
    const parsed = parsePlan(asFile({ week: { 1: 'r1' }, name: 123 }), builtIns)
    expect(parsed.week).toEqual({ 1: 'r1' })
    expect(parsed.name).toBe('123')
    expect(parsePlan(asFile({ name: '  Push  ' }), builtIns).name).toBe('Push')
  })

  it('skips custom exercises with no id and null rows', () => {
    const parsed = parsePlan(asFile({ customEx: [null, { n: 'No id', bp: 'arms' }, { id: 'c1', n: 'Kept', bp: 'arms' }] }), builtIns)
    expect(parsed.customEx.map(c => c.id)).toEqual(['c1'])
  })

  it('skips routines with no exercise list and null rows, and null or id-less exercise rows', () => {
    const parsed = parsePlan(asFile({
      routines: [null, { id: 'bare', name: 'No list' }, { id: 'r1', name: 'A', ex: [null, { sets: 3 }, { id: BARBELL_BENCH, sets: 3, reps: 8 }] }],
    }), builtIns)
    expect(parsed.routines.map(r => r.name)).toEqual(['A'])
    expect(parsed.routines[0].ex).toHaveLength(1)
    expect(parsed.dropped).toBe(4)
  })

  it('gives a routine with no icon no icon key', () => {
    expect(parsePlan(asFile(), builtIns).routines[0]).not.toHaveProperty('icon')
  })

  it('keeps a same-named custom exercise of another body part as a separate exercise', () => {
    const s = { schemaVersion: SCHEMA_VERSION, routines: [], customEx: [{ id: 'mine', name: 'Plank', bodyPart: 'waist' }], week: {} }
    mergePlan(s, { unit: null, routines: [], week: {}, customEx: [{ id: 'f1', name: 'plank', bodyPart: 'legs' }] })
    expect(s.customEx.map(c => c.bodyPart)).toEqual(['waist', 'legs'])
  })

  it('leaves empty fields out of a merged custom exercise', () => {
    const s = { schemaVersion: SCHEMA_VERSION, routines: [], customEx: [], week: {} }
    mergePlan(s, { unit: null, routines: [], week: {}, customEx: [{ id: 'f1', name: 'Odd', bodyPart: 'legs', tg: '', desc: '' }] })
    expect(Object.keys(s.customEx[0])).not.toContain('tg')
    expect(Object.keys(s.customEx[0])).not.toContain('desc')
  })

  it('schedules nothing for a weekday whose routine is not in the file', () => {
    const s = { schemaVersion: SCHEMA_VERSION, routines: [], customEx: [], week: { 1: 'old' } }
    mergePlan(s, { unit: null, routines: [], week: { 2: 'ghost' }, customEx: [] }, { schedule: true })
    expect(Object.keys(s.week)).toEqual([])
  })
})

describe('plan files from a bare Profile and a bare bundle', () => {
  it('builds an empty bundle from a Profile with no routines or customs, and keeps a Routine progression', () => {
    const bare = buildPlanBundle({})
    expect(bare.routines).toEqual([])
    expect(bare.customEx).toEqual([])
    expect(bare.week).toEqual({})
    expect(bare.name).toBe('')
    const bundle = buildPlanBundle({ routines: [{ id: 'r1', name: 'A', prog: 'linear' }, { id: 'r2', name: 'B', ex: [] }] })
    expect(bundle.routines[0]).toMatchObject({ prog: 'linear', ex: [] })
    expect(bundle.routines[1]).not.toHaveProperty('prog')
  })

  it('starts a Profile with no custom exercises at an empty list when merging', () => {
    const s = { schemaVersion: SCHEMA_VERSION, routines: [] }
    mergePlan(s, { unit: null, routines: [], week: {}, customEx: [] })
    expect(s.customEx).toEqual([])
  })

  it('merges nothing, and refuses nothing loudly, into a Profile with no routine list', () => {
    const s = { schemaVersion: SCHEMA_VERSION, customEx: [] }
    expect(() => mergePlan(s, { unit: null, routines: [{ id: 'r1', name: 'X', ex: [] }], week: {}, customEx: [] })).not.toThrow()
    expect(mergePlan(s, { unit: null, routines: [{ id: 'r1', name: 'X', ex: [] }], week: {}, customEx: [] })).toEqual({ routines: 1 })
  })

  it('treats a nameless custom exercise as the same exercise as a nameless one already held', () => {
    const s = { schemaVersion: SCHEMA_VERSION, routines: [], customEx: [{ id: 'mine', bodyPart: 'legs' }], week: {} }
    mergePlan(s, { unit: null, routines: [{ id: 'r1', name: 'Legs', ex: [{ id: 'f1', sets: 3 }] }], week: {}, customEx: [{ id: 'f1', bodyPart: 'legs' }] })
    expect(s.customEx).toHaveLength(1)
    expect(s.routines[0].ex[0].id).toBe('mine')
  })

  it('imports a routine with no name, no exercise list, and a superset group intact', () => {
    const s = { schemaVersion: SCHEMA_VERSION, routines: [], customEx: [], week: {} }
    mergePlan(s, {
      unit: null,
      routines: [
        { id: 'r1', ex: [{ id: BARBELL_BENCH, sets: 3, group: 'sg-1' }, { id: BARBELL_BENCH, sets: 3, group: 'sg-1' }] },
        { id: 'r2', name: 'Bare' },
      ],
      week: {},
      customEx: [],
    })
    expect(s.routines[0].name).toBe('Shared routine')
    expect(s.routines[0].ex.map(e => e.group)).toEqual(['sg-1', 'sg-1'])
    expect(s.routines[1].ex).toEqual([])
  })

  it('imports an exercise row with no id as an id-less row', () => {
    const s = { schemaVersion: SCHEMA_VERSION, routines: [], customEx: [], week: {} }
    mergePlan(s, { unit: null, routines: [{ id: 'r1', name: 'Odd', ex: [{ sets: 3 }] }], week: {}, customEx: [] })
    expect(s.routines[0].ex).toHaveLength(1)
    expect(s.routines[0].ex[0].id).toBe('')
  })
})

describe('planPrintData on a sparse Profile', () => {
  it('shows each exercise’s body part, except cardio, and reads a Profile with no week', () => {
    const plan = planPrintData({
      routines: [{ id: 'r1', name: 'A', ex: [{ id: BARBELL_BENCH, sets: 3, reps: 8 }, { id: CARDIO, sets: 1, min: 20, speed: 10 }] }],
    })
    expect(plan.routines[0].groups.map(g => g[0].part)).toEqual(['chest', ''])
    expect(plan.week.map(d => d.routine)).toEqual(Array(7).fill(null))
  })
})

describe('plan files from a newer version of Sky', () => {
  it.each([2, 99, 'next'])('refuses sky_plan %o', sky_plan => {
    expect(() => parsePlan({ sky_plan, routines: [] }, builtIns)).toThrow('this plan is from a newer version of Sky')
  })
})
