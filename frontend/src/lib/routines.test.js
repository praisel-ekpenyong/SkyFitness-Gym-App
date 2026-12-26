import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { actRoutine, routineView } from './routines.ts'
import { catalogueOf } from './catalogue.ts'
import { act } from './active-workout.ts'
import { DEFAULT_GLYPH } from './glyphs.ts'
import { t } from './i18n.ts'
import { defaultConfig } from './target-config.ts'
import { SCHEMA_VERSION } from './profile/index.ts'

const customLift = { id: 'c-custom', name: 'Custom lift', custom: true }

describe('Routine Domain Module (lib/routines.ts)', () => {
  let S

  beforeEach(() => {
    S = {
      schemaVersion: SCHEMA_VERSION,
      routines: [
        {
          id: 'r-push',
          name: 'Push Day',
          icon: '💪',
          prog: 'double',
          ex: [
            { id: '0025', sets: 3, reps: 8, weight: 60, mode: 'reps', notes: 'Bench cue' },
            { id: '0026', sets: 3, reps: 10, weight: 50, mode: 'reps' },
            { id: '0027', sets: 3, reps: 12, weight: 15, mode: 'reps' },
          ],
        },
      ],
      week: { 1: 'r-push', 3: 'r-push' },
      dayPlan: { '2026-11-20': 'r-push' },
    }
  })

  describe('actRoutine: create', () => {
    it('creates a routine with unique ID, default localized name, default icon, empty ex array and appends to S.routines', () => {
      const res = actRoutine(S, { type: 'create' })
      expect(res.ok).toBe(true)
      expect(res.result).toBeDefined()
      expect(res.result.id).toMatch(/^[a-z0-9_-]+$/i)
      expect(res.result.name).toBe(t('New routine'))
      expect(res.result.icon).toBe(DEFAULT_GLYPH)
      expect(res.result).not.toHaveProperty('emoji')
      expect(res.result.ex).toEqual([])
      expect(S.routines).toHaveLength(2)
      expect(S.routines[1]).toEqual(res.result)
    })

    it('keeps an id the caller provides, and defaults an empty name or icon', () => {
      const named = actRoutine(S, { type: 'create', id: 'r-legs', name: '', icon: '' })
      expect(named.result.id).toBe('r-legs')
      expect(named.result.name).toBe(t('New routine'))
      expect(named.result.icon).toBe(DEFAULT_GLYPH)
      expect(S.routines.at(-1).id).toBe('r-legs')
    })

    it('respects custom name and icon if provided', () => {
      const res = actRoutine(S, { type: 'create', name: 'Leg Day', icon: '🦵' })
      expect(res.ok).toBe(true)
      expect(res.result.name).toBe('Leg Day')
      expect(res.result.icon).toBe('🦵')
      expect(res.result).not.toHaveProperty('emoji')
      expect(S.routines[1].name).toBe('Leg Day')
    })
  })

  describe('actRoutine: delete', () => {
    it('removes the routine from S.routines and calls detachRoutine to clean week and dayPlan', () => {
      const res = actRoutine(S, { type: 'delete', routineId: 'r-push' })
      expect(res.ok).toBe(true)
      expect(S.routines).toHaveLength(0)
      expect(S.week[1]).toBeUndefined()
      expect(S.week[3]).toBeUndefined()
      expect(S.dayPlan['2026-11-20']).toBeUndefined()
    })

    it('refuses unknown routineId with { ok: false }', () => {
      const res = actRoutine(S, { type: 'delete', routineId: 'r-nonexistent' })
      expect(res.ok).toBe(false)
      expect(S.routines).toHaveLength(1)
      expect(S.week[1]).toBe('r-push')
    })
  })

  describe('actRoutine: rename', () => {
    it('updates routine name', () => {
      const res = actRoutine(S, { type: 'rename', routineId: 'r-push', name: 'Upper Body Power' })
      expect(res.ok).toBe(true)
      expect(S.routines[0].name).toBe('Upper Body Power')
    })

    it('clears the name when the command names none', () => {
      expect(actRoutine(S, { type: 'rename', routineId: 'r-push' }).ok).toBe(true)
      expect(S.routines[0].name).toBe('')
      expect(actRoutine(S, { type: 'setGlyph', routineId: 'r-push' }).ok).toBe(true)
      expect(S.routines[0].icon).toBe('')
    })

    it('returns { ok: false } for unknown routineId', () => {
      const res = actRoutine(S, { type: 'rename', routineId: 'r-unknown', name: 'Test' })
      expect(res.ok).toBe(false)
    })
  })

  describe('actRoutine: setGlyph', () => {
    it('updates routine icon', () => {
      const res = actRoutine(S, { type: 'setGlyph', routineId: 'r-push', icon: '🔥' })
      expect(res.ok).toBe(true)
      expect(S.routines[0].icon).toBe('🔥')
      expect(S.routines[0]).not.toHaveProperty('emoji')
    })

    it('returns { ok: false } for unknown routineId', () => {
      const res = actRoutine(S, { type: 'setGlyph', routineId: 'r-unknown', icon: '🔥' })
      expect(res.ok).toBe(false)
    })
  })

  describe('actRoutine: setProgression', () => {
    it('updates routine prog', () => {
      const res = actRoutine(S, { type: 'setProgression', routineId: 'r-push', prog: 'linear' })
      expect(res.ok).toBe(true)
      expect(S.routines[0].prog).toBe('linear')
    })

    it('returns { ok: false } for unknown routineId', () => {
      const res = actRoutine(S, { type: 'setProgression', routineId: 'r-unknown', prog: 'linear' })
      expect(res.ok).toBe(false)
    })
  })

  describe('actRoutine: results are fresh', () => {
    it('returns a copy of the created Routine and the added exercise, never the node in the state', () => {
      const created = actRoutine(S, { type: 'create', name: 'Leg Day' })
      expect(created.result).toEqual(S.routines.at(-1))
      expect(created.result).not.toBe(S.routines.at(-1))
      const added = actRoutine(S, { type: 'addExercise', routineId: 'r-push', exId: '0001' })
      expect(added.result).toEqual(S.routines[0].ex.at(-1))
      expect(added.result).not.toBe(S.routines[0].ex.at(-1))
    })
  })

  describe('actRoutine: addExercise', () => {
    it('seeds a target-less exercise with defaultConfig(exId) and appends it to routine.ex', () => {
      const res = actRoutine(S, { type: 'addExercise', routineId: 'r-push', exId: '0001' })
      expect(res.ok).toBe(true)
      const expected = { id: '0001', sets: 3, reps: 10, weight: 0, mode: 'reps', rowId: expect.any(String) }
      expect(S.routines[0].ex).toHaveLength(4)
      expect(S.routines[0].ex[3]).toEqual(expected)
      expect(res.result).toEqual(expected)
    })

    it('merges provided target over defaultConfig', () => {
      const res = actRoutine(S, {
        type: 'addExercise',
        routineId: 'r-push',
        exId: '0001',
        target: { sets: 5, reps: 5, weight: 100 },
      })
      expect(res.ok).toBe(true)
      expect(S.routines[0].ex[3]).toEqual({ id: '0001', sets: 5, reps: 5, weight: 100, mode: 'reps', rowId: expect.any(String) })
    })

    it('stores no bodyweight flag that only repeats the catalogue\'s (Default decides)', () => {
      actRoutine(S, { type: 'addExercise', routineId: 'r-push', exId: '0001', target: { sets: 3, reps: 15 } })
      expect(S.routines[0].ex[3]).not.toHaveProperty('bodyweight')
      actRoutine(S, { type: 'addExercise', routineId: 'r-push', exId: '0001', target: { sets: 3, reps: 15, bodyweight: false } })
      expect(S.routines[0].ex[4].bodyweight).toBe(false)
    })

    it('sanitizes notes via cleanNote, stripping whitespace or deleting empty notes', () => {
      actRoutine(S, {
        type: 'addExercise',
        routineId: 'r-push',
        exId: '0002',
        target: { notes: '  pad height 2  ' },
      })
      expect(S.routines[0].ex[3].notes).toBe('pad height 2')

      actRoutine(S, {
        type: 'addExercise',
        routineId: 'r-push',
        exId: '0003',
        target: { notes: '     ' },
      })
      expect(S.routines[0].ex[4].notes).toBeUndefined()
    })

    it('seeds mode-specific defaults when target specifies a non-default mode', () => {
      actRoutine(S, {
        type: 'addExercise',
        routineId: 'r-push',
        exId: '0025',
        target: { mode: 'time' },
      })
      const added = S.routines[0].ex[3]
      expect(added.mode).toBe('time')
      expect(added.sec).toBe(45)
      expect(added.reps).toBeUndefined()
    })

    it('returns { ok: false } for unknown routineId or missing exId', () => {
      expect(actRoutine(S, { type: 'addExercise', routineId: 'r-unknown', exId: '0001' }).ok).toBe(false)
      expect(actRoutine(S, { type: 'addExercise', routineId: 'r-push', exId: null }).ok).toBe(false)
    })

    it('starts the exercise list of a Routine that has none', () => {
      S.routines.push({ id: 'r-bare', name: 'Bare' })
      const res = actRoutine(S, { type: 'addExercise', routineId: 'r-bare', exId: '0001' })
      expect(res.ok).toBe(true)
      expect(S.routines[1].ex.map(e => e.id)).toEqual(['0001'])
    })

    it('adds a registered custom exercise', () => {
      S.customEx = [customLift]
      const res = actRoutine(S, { type: 'addExercise', routineId: 'r-push', exId: 'c-custom' })
      expect(res.ok).toBe(true)
      expect(S.routines[0].ex[3].id).toBe('c-custom')
    })
  })

  describe('actRoutine: import', () => {
    it('adds a whole Routine with a fresh id, keeping its name, glyph and progression style', () => {
      const res = actRoutine(S, {
        type: 'import',
        routine: { id: 'foreign-id', name: 'Legs', icon: 'legs', prog: 'linear', ex: [{ id: '0043', sets: 4, reps: 8 }] },
      })
      expect(res.ok).toBe(true)
      expect(S.routines).toHaveLength(2)
      expect(S.routines[1]).toEqual(res.result)
      expect(res.result.id).not.toBe('foreign-id')
      expect(res.result.id).not.toBe('r-push')
      expect(res.result).toMatchObject({ name: 'Legs', icon: 'legs', prog: 'linear' })
      expect(res.result).not.toHaveProperty('emoji')
    })

    it('builds each row the way addExercise builds one, with a fresh rowId', () => {
      const rows = [
        { id: '0001', sets: 5, reps: 5, weight: 100, rowId: 'stale' },
        { id: '0025', mode: 'time', notes: '  pause  ' },
        { id: '0002' },
      ]
      const res = actRoutine(S, { type: 'import', routine: { name: 'Mixed', ex: rows } })
      const builtId = actRoutine(S, { type: 'create' }).result.id
      rows.forEach(({ id, ...target }) => actRoutine(S, { type: 'addExercise', routineId: builtId, exId: id, target }))
      const built = S.routines.find(r => r.id === builtId)
      const withoutRowId = (/** @type {any[]} */ ex) => ex.map(({ rowId, ...rest }) => rest)
      expect(withoutRowId(res.result.ex)).toEqual(withoutRowId(built.ex))
      expect(res.result.ex.every(e => typeof e.rowId === 'string' && e.rowId && e.rowId !== 'stale')).toBe(true)
      expect(new Set(res.result.ex.map(e => e.rowId)).size).toBe(3)
    })

    it('leaves out a progression style the Routine does not have', () => {
      const res = actRoutine(S, { type: 'import', routine: { name: 'Plain', icon: 'barbell', ex: [] } })
      expect(res.result).not.toHaveProperty('prog')
      expect(res.result.ex).toEqual([])
    })

    it('keeps a superset pair and drops a lone superset tag', () => {
      const res = actRoutine(S, {
        type: 'import',
        routine: { name: 'SS', ex: [{ id: '0001', group: 'a' }, { id: '0002', group: 'a' }, { id: '0003', group: 'b' }] },
      })
      expect(res.result.ex.map(e => e.group)).toEqual(['a', 'a', undefined])
    })

    it('refuses a Profile with no Routine list', () => {
      expect(actRoutine({ schemaVersion: SCHEMA_VERSION }, { type: 'import', routine: { name: 'X', ex: [] } })).toStrictEqual({ ok: false })
    })

    it('defaults the name and glyph and reads a missing exercise list as empty', () => {
      const res = actRoutine(S, { type: 'import', routine: { ex: 'nope' } })
      expect(res.ok).toBe(true)
      expect(res.result.name).toBe(t('New routine'))
      expect(res.result.icon).toBe(DEFAULT_GLYPH)
      expect(res.result.ex).toEqual([])
      const noId = actRoutine(S, { type: 'import', routine: { name: 'NoId', ex: [{ sets: 3 }] } })
      expect(noId.ok).toBe(true)
      expect(noId.result.ex[0].id).toBe('')
      expect(noId.result.ex[0].sets).toBe(3)
    })
  })

  describe('actRoutine: removeExercise', () => {
    it('splices entry and calls cleanupSg on routine.ex', () => {
      S.routines[0].ex[0].group = 'sg-0-1'
      S.routines[0].ex[1].group = 'sg-0-1'

      const res = actRoutine(S, { type: 'removeExercise', routineId: 'r-push', index: 0 })
      expect(res.ok).toBe(true)
      expect(S.routines[0].ex).toHaveLength(2)
      expect(S.routines[0].ex[0].id).toBe('0026')
      expect(S.routines[0].ex[0].group).toBeUndefined()
    })

    it('returns { ok: false } for out of bounds index', () => {
      expect(actRoutine(S, { type: 'removeExercise', routineId: 'r-push', index: -1 }).ok).toBe(false)
      expect(actRoutine(S, { type: 'removeExercise', routineId: 'r-push', index: 10 }).ok).toBe(false)
    })

    it('preserves valid superset groups while dissolving a lone sg tag', () => {
      S.routines[0].ex = [
        { id: '0025', sets: 3, reps: 8, weight: 60, mode: 'reps', group: 'g1' },
        { id: '0026', sets: 3, reps: 10, weight: 50, mode: 'reps', group: 'g1' },
        { id: '0027', sets: 3, reps: 10, weight: 40, mode: 'reps', group: 'g2' },
        { id: '0028', sets: 3, reps: 10, weight: 30, mode: 'reps', group: 'g2' },
      ]
      const res = actRoutine(S, { type: 'removeExercise', routineId: 'r-push', index: 0 })
      expect(res.ok).toBe(true)
      expect(S.routines[0].ex.map(e => [e.id, e.group])).toEqual([
        ['0026', undefined],
        ['0027', 'g2'],
        ['0028', 'g2'],
      ])
    })
  })

  describe('actRoutine: purgeExercise', () => {
    it('removes the exercise from every Routine and unpairs the partner it leaves alone', () => {
      S.routines[0].ex[1].group = 'ss-1'
      S.routines[0].ex[2].group = 'ss-1'
      S.routines.push({ id: 'r-pull', name: 'Pull', icon: DEFAULT_GLYPH, ex: [{ id: '0027' }, { id: '0047' }, { id: '0027' }] })

      const res = actRoutine(S, { type: 'purgeExercise', exId: '0027' })

      expect(res.ok).toBe(true)
      expect(S.routines[0].ex.map(e => e.id)).toEqual(['0025', '0026'])
      expect(S.routines[0].ex[1].group).toBeUndefined()
      expect(S.routines[1].ex.map(e => e.id)).toEqual(['0047'])
    })

    it('keeps a superset paired when two partners stay adjacent', () => {
      S.routines[0].ex.forEach(e => { e.group = 'ss-3' })

      actRoutine(S, { type: 'purgeExercise', exId: '0026' })

      expect(S.routines[0].ex.map(e => [e.id, e.group])).toEqual([['0025', 'ss-3'], ['0027', 'ss-3']])
    })

    it('purges a custom exercise from every Routine and leaves valid superset groups in each', () => {
      S.customEx = [{ id: 'c-1', name: 'Custom Fly', bodyPart: 'chest', target: 'pectorals' }]
      S.routines = [
        {
          id: 'r-1', name: 'A', icon: '💪',
          ex: [
            { id: 'c-1', sets: 3, reps: 10, weight: 20, group: 'sg-1' },
            { id: '0025', sets: 3, reps: 8, weight: 60, group: 'sg-1' },
          ],
        },
        {
          id: 'r-2', name: 'B', icon: '🏋️',
          ex: [
            { id: '0026', sets: 3, reps: 10, weight: 50, group: 'sg-2' },
            { id: 'c-1', sets: 3, reps: 10, weight: 20, group: 'sg-2' },
            { id: '0027', sets: 3, reps: 10, weight: 40, group: 'sg-2' },
          ],
        },
      ]

      const res = actRoutine(S, { type: 'purgeExercise', exId: 'c-1' })
      expect(res.ok).toBe(true)
      expect(S.routines[0].ex.map(e => [e.id, e.group])).toEqual([['0025', undefined]])
      expect(S.routines[1].ex.map(e => [e.id, e.group])).toEqual([['0026', 'sg-2'], ['0027', 'sg-2']])
    })

    it('refuses without an exercise id and changes nothing', () => {
      const before = JSON.stringify(S)
      expect(actRoutine(S, { type: 'purgeExercise' }).ok).toBe(false)
      expect(JSON.stringify(S)).toBe(before)
    })
  })

  describe('actRoutine: moveExercise', () => {
    it('checks bounds, swaps entries, and calls cleanupSg(routine.ex)', () => {
      S.routines[0].ex[0].group = 'sg-0-1'
      S.routines[0].ex[1].group = 'sg-0-1'

      const res1 = actRoutine(S, { type: 'moveExercise', routineId: 'r-push', index: 0, dir: 1 })
      expect(res1.ok).toBe(true)
      expect(S.routines[0].ex[0].id).toBe('0026')
      expect(S.routines[0].ex[1].id).toBe('0025')
      expect(S.routines[0].ex[0].group).toBe('sg-0-1')
      expect(S.routines[0].ex[1].group).toBe('sg-0-1')

      const res2 = actRoutine(S, { type: 'moveExercise', routineId: 'r-push', index: 2, dir: -1 })
      expect(res2.ok).toBe(true)
      expect(S.routines[0].ex.map(e => e.id)).toEqual(['0026', '0027', '0025'])
      expect(S.routines[0].ex[0].group).toBeUndefined()
      expect(S.routines[0].ex[2].group).toBeUndefined()
    })

    it('refuses move out of bounds with { ok: false }', () => {
      expect(actRoutine(S, { type: 'moveExercise', routineId: 'r-push', index: 0, dir: -1 }).ok).toBe(false)
      expect(actRoutine(S, { type: 'moveExercise', routineId: 'r-push', index: 2, dir: 1 }).ok).toBe(false)
      expect(actRoutine(S, { type: 'moveExercise', routineId: 'r-push', index: 5, dir: 1 }).ok).toBe(false)
    })

    it('preserves valid superset groups while dissolving split or lone sg tags', () => {
      S.routines[0].ex = [
        { id: '0025', sets: 3, reps: 8, weight: 60, mode: 'reps', group: 'g1' },
        { id: '0026', sets: 3, reps: 10, weight: 50, mode: 'reps', group: 'g1' },
        { id: '0027', sets: 3, reps: 10, weight: 40, mode: 'reps' },
        { id: '0028', sets: 3, reps: 10, weight: 30, mode: 'reps', group: 'g2' },
        { id: '0029', sets: 3, reps: 10, weight: 20, mode: 'reps', group: 'g2' },
      ]
      expect(actRoutine(S, { type: 'moveExercise', routineId: 'r-push', index: 3, dir: 1 }).ok).toBe(true)
      expect(S.routines[0].ex.map(e => [e.id, e.group])).toEqual([
        ['0025', 'g1'],
        ['0026', 'g1'],
        ['0027', undefined],
        ['0029', 'g2'],
        ['0028', 'g2'],
      ])
      expect(actRoutine(S, { type: 'moveExercise', routineId: 'r-push', index: 1, dir: 1 }).ok).toBe(true)
      expect(S.routines[0].ex.map(e => [e.id, e.group])).toEqual([
        ['0025', undefined],
        ['0027', undefined],
        ['0026', undefined],
        ['0029', 'g2'],
        ['0028', 'g2'],
      ])
    })
  })

  describe('actRoutine: replaceExercise', () => {
    it('swaps entry in place, clears notes per ADR 0015, seeds defaults, and normalizes superset via cleanupSg', () => {
      expect(S.routines[0].ex[0].notes).toBe('Bench cue')
      S.routines[0].ex[0].group = 'sg-0-1'
      S.routines[0].ex[1].group = 'sg-0-1'

      const res = actRoutine(S, {
        type: 'replaceExercise',
        routineId: 'r-push',
        index: 0,
        exId: '0028',
        target: { sets: 4, reps: 6, weight: 80 },
      })

      expect(res.ok).toBe(true)
      expect(S.routines[0].ex[0].id).toBe('0028')
      expect(S.routines[0].ex[0].sets).toBe(4)
      expect(S.routines[0].ex[0].reps).toBe(6)
      expect(S.routines[0].ex[0].weight).toBe(80)
      expect(S.routines[0].ex[0].notes).toBeUndefined()
      expect(S.routines[0].ex[0].group).toBe('sg-0-1')
      expect(S.routines[0].ex[1].group).toBe('sg-0-1')
    })

    it('dissolves an orphaned superset tag introduced on replaceExercise', () => {
      const res = actRoutine(S, {
        type: 'replaceExercise',
        routineId: 'r-push',
        index: 0,
        exId: '0028',
        target: { group: 'sg-lone' },
      })
      expect(res.ok).toBe(true)
      expect(S.routines[0].ex[0].group).toBeUndefined()
      expect(res.result.group).toBeUndefined()
    })

    it('sanitizes any new notes provided during replacement', () => {
      actRoutine(S, {
        type: 'replaceExercise',
        routineId: 'r-push',
        index: 0,
        exId: '0028',
        target: { notes: '  incline angle 30  ' },
      })
      expect(S.routines[0].ex[0].notes).toBe('incline angle 30')
    })

    it('returns { ok: false } for invalid index or unknown routine', () => {
      expect(actRoutine(S, { type: 'replaceExercise', routineId: 'r-push', index: -1, exId: '0028' }).ok).toBe(false)
      expect(actRoutine(S, { type: 'replaceExercise', routineId: 'r-push', index: 10, exId: '0028' }).ok).toBe(false)
      expect(actRoutine(S, { type: 'replaceExercise', routineId: 'r-unknown', index: 0, exId: '0028' }).ok).toBe(false)
    })
  })

  describe('actRoutine: toggleSuperset', () => {
    it('pairs adjacent exercises when unpaired, and unpairs when already paired, calling cleanupSg', () => {
      expect(S.routines[0].ex[0].group).toBeUndefined()
      expect(S.routines[0].ex[1].group).toBeUndefined()

      const resPair = actRoutine(S, { type: 'toggleSuperset', routineId: 'r-push', index: 0 })
      expect(resPair.ok).toBe(true)
      expect(S.routines[0].ex[0].group).toBeDefined()
      expect(S.routines[0].ex[1].group).toBe(S.routines[0].ex[0].group)

      const resUnpair = actRoutine(S, { type: 'toggleSuperset', routineId: 'r-push', index: 0 })
      expect(resUnpair.ok).toBe(true)
      expect(S.routines[0].ex[0].group).toBeUndefined()
      expect(S.routines[0].ex[1].group).toBeUndefined()
    })

    it('pairs two rows that carry different groups into one group', () => {
      S.routines[0].ex[0].group = 'g1'
      S.routines[0].ex[1].group = 'g2'
      const res = actRoutine(S, { type: 'toggleSuperset', routineId: 'r-push', index: 0 })
      expect(res.ok).toBe(true)
      expect(S.routines[0].ex.slice(0, 2).map(e => e.group)).toEqual(['g1', 'g1'])
    })

    it('returns { ok: false } when index is out of bounds', () => {
      expect(actRoutine(S, { type: 'toggleSuperset', routineId: 'r-push', index: 2 }).ok).toBe(false)
      expect(actRoutine(S, { type: 'toggleSuperset', routineId: 'r-push', index: -1 }).ok).toBe(false)
      expect(actRoutine(S, { type: 'toggleSuperset', routineId: 'r-push', index: 3 }).ok).toBe(false)
    })
  })

  describe('actRoutine: syncFromWorkout', () => {
    const doneSets = n => Array.from({ length: n }, () => ({ weight: 60, r: 8, done: true, phase: 'work' }))

    it('applies the finished Workout to the Routine as it is now, keeping exercises the session never trained', () => {
      S.workouts = [{
        id: 'w1', routineId: 'r-push',
        entries: [
          { id: '0025', target: { id: '0025', sets: 3, reps: 8, weight: 60, mode: 'reps', notes: 'Bench cue' }, notes: 'Bench cue', sets: doneSets(4) },
          { id: '0028', target: { id: '0028', sets: 3, reps: 10, weight: 30, mode: 'reps' }, notes: 'New cue', sets: doneSets(3) },
        ],
      }]

      const res = actRoutine(S, { type: 'syncFromWorkout', workoutId: 'w1', entries: S.workouts[0].entries })
      expect(res.ok).toBe(true)
      expect(S.routines[0].ex.map(e => e.id)).toEqual(['0025', '0028', '0026', '0027'])
      expect(S.routines[0].ex[0]).toMatchObject({ sets: 4, reps: 8, weight: 60, notes: 'Bench cue' })
      expect(S.routines[0].ex[1]).toMatchObject({ sets: 3, reps: 10, weight: 30, notes: 'New cue' })
      expect(S.routines[0].ex[2]).toMatchObject({ id: '0026', sets: 3, reps: 10, weight: 50 })
      expect(S.routines[0].ex[3]).toMatchObject({ id: '0027', sets: 3, reps: 12, weight: 15 })
      expect(S.routines[0].ex.every(e => typeof e.rowId === 'string' && e.rowId)).toBe(true)
      expect(S.routines[0].ex[0]).not.toBe(S.workouts[0].entries[0].target)
      expect(S.routines[0].ex[1]).not.toBe(S.workouts[0].entries[1].target)
    })

    it('dissolves lone or split superset tags the session left behind', () => {
      S.workouts = [{
        id: 'w1', routineId: 'r-push',
        entries: [
          { id: '0025', group: 's1', target: { id: '0025', sets: 3 }, sets: doneSets(3) },
          { id: '0026', target: { id: '0026', sets: 3 }, sets: doneSets(3) },
          { id: '0027', group: 's1', target: { id: '0027', sets: 3 }, sets: doneSets(3) },
          { id: '0028', group: 's2', target: { id: '0028', sets: 3 }, sets: doneSets(3) },
          { id: '0029', group: 's2', target: { id: '0029', sets: 3 }, sets: doneSets(3) },
        ],
      }]

      const res = actRoutine(S, { type: 'syncFromWorkout', workoutId: 'w1', entries: S.workouts[0].entries })
      expect(res.ok).toBe(true)
      expect(S.routines[0].ex.map(e => e.group)).toEqual([undefined, undefined, undefined, 's2', 's2'])
    })

    it('returns { ok: false } for an unknown Workout, a Freestyle Workout, or a missing workoutId', () => {
      S.workouts = [{ id: 'w-free', routineId: null, entries: [{ id: '0025', target: { sets: 3 }, sets: doneSets(1) }] }]
      expect(actRoutine(S, { type: 'syncFromWorkout', workoutId: 'w-unknown', entries: S.workouts[0].entries }).ok).toBe(false)
      expect(actRoutine(S, { type: 'syncFromWorkout', workoutId: 'w-free', entries: S.workouts[0].entries }).ok).toBe(false)
      expect(actRoutine(S, { type: 'syncFromWorkout' }).ok).toBe(false)
      expect(actRoutine(null, { type: 'syncFromWorkout', workoutId: 'w1', entries: [] }).ok).toBe(false)
      expect(actRoutine({ schemaVersion: SCHEMA_VERSION }, { type: 'syncFromWorkout', workoutId: 'w1', entries: [] }).ok).toBe(false)
      expect(actRoutine({ schemaVersion: SCHEMA_VERSION, routines: null, workouts: [] }, { type: 'syncFromWorkout', workoutId: 'w1', entries: [] }).ok).toBe(false)
      expect(S.routines[0].ex).toHaveLength(3)
    })

    it('keeps an exercise added to the Routine after the finish, alongside the session change', () => {
      const P = {
        schemaVersion: SCHEMA_VERSION, unit: 'kg', restSec: 90, workouts: [], exWeights: {}, bodyweight: [], week: {}, dayPlan: {},
        routines: [{ id: 'r-push', name: 'Push Day', ex: [{ id: '0025', sets: 3, reps: 8, weight: 60, mode: 'reps' }] }],
      }
      act(P, { type: 'begin', routineId: 'r-push', bw: 80 })
      act(P, { type: 'addSet', entry: 0 })
      for (let i = 0; i < 4; i++) act(P, { type: 'toggle', entry: 0, set: i })
      const { result } = act(P, { type: 'finish' })
      expect(result.routineSync).not.toHaveProperty('syncedEx')
      expect(result.routineSync.changes).toContainEqual({ kind: 'sets', ids: ['0025'], from: 3, to: 4 })

      actRoutine(P, { type: 'addExercise', routineId: 'r-push', exId: '0026', target: { sets: 2, reps: 10, weight: 50 } })
      const res = actRoutine(P, { type: 'syncFromWorkout', workoutId: result.workout.id, entries: result.routineSync.entries })
      expect(res.ok).toBe(true)
      expect(P.routines[0].ex.map(e => e.id)).toEqual(['0025', '0026'])
      expect(P.routines[0].ex[0].sets).toBe(4)
      expect(P.routines[0].ex[1]).toMatchObject({ sets: 2, reps: 10, weight: 50 })
    })

    it('applies an in-session removal at Done while keeping an exercise added after the finish', () => {
      const P = {
        schemaVersion: SCHEMA_VERSION, unit: 'kg', restSec: 90, workouts: [], exWeights: {}, bodyweight: [], week: {}, dayPlan: {},
        routines: [{ id: 'r-push', name: 'Push Day', ex: [
          { id: '0025', sets: 3, reps: 8, weight: 60, mode: 'reps' },
          { id: '0026', sets: 3, reps: 10, weight: 50, mode: 'reps' },
        ] }],
      }
      act(P, { type: 'begin', routineId: 'r-push', bw: 80 })
      act(P, { type: 'removeExercise', entry: 1 })
      for (let i = 0; i < 3; i++) act(P, { type: 'toggle', entry: 0, set: i })
      const { result } = act(P, { type: 'finish' })
      expect(result.routineSync.changes).toContainEqual({ kind: 'removed', ids: ['0026'] })

      actRoutine(P, { type: 'addExercise', routineId: 'r-push', exId: '0027', target: { sets: 2, reps: 12, weight: 15 } })
      const res = actRoutine(P, { type: 'syncFromWorkout', workoutId: result.workout.id, entries: result.routineSync.entries })
      expect(res.ok).toBe(true)
      expect(P.routines[0].ex.map(e => e.id)).toEqual(['0025', '0027'])
      expect(P.routines[0].ex[1]).toMatchObject({ sets: 2, reps: 12, weight: 15 })
    })

    it('applies an in-session replacement at Done, drops the old row and keeps a post-finish addition', () => {
      const P = {
        schemaVersion: SCHEMA_VERSION, unit: 'kg', restSec: 90, workouts: [], exWeights: {}, bodyweight: [], week: {}, dayPlan: {},
        routines: [{ id: 'r-push', name: 'Push Day', ex: [
          { id: '0025', sets: 3, reps: 8, weight: 60, mode: 'reps' },
          { id: '0026', sets: 3, reps: 10, weight: 50, mode: 'reps' },
        ] }],
      }
      act(P, { type: 'begin', routineId: 'r-push', bw: 80 })
      act(P, { type: 'replaceExercise', entry: 1, exId: '0028' })
      for (let i = 0; i < 3; i++) act(P, { type: 'toggle', entry: 0, set: i })
      for (let i = 0; i < P.active.entries[1].sets.length; i++) act(P, { type: 'toggle', entry: 1, set: i })
      const { result } = act(P, { type: 'finish' })
      expect(result.routineSync.changes).toContainEqual({ kind: 'replaced', ids: ['0026', '0028'] })

      actRoutine(P, { type: 'addExercise', routineId: 'r-push', exId: '0027', target: { sets: 2, reps: 12, weight: 15 } })
      const res = actRoutine(P, { type: 'syncFromWorkout', workoutId: result.workout.id, entries: result.routineSync.entries })
      expect(res.ok).toBe(true)
      expect(P.routines[0].ex.map(e => e.id)).toEqual(['0025', '0028', '0027'])
    })

    describe('changes to exercises the lifter never logged', () => {
      const started = () => {
        const P = /** @type {any} */ ({
          schemaVersion: SCHEMA_VERSION, unit: 'kg', restSec: 90, workouts: [], exWeights: {}, bodyweight: [], week: {}, dayPlan: {},
          routines: [{ id: 'r-push', name: 'Push Day', ex: [
            { id: '0025', sets: 3, reps: 8, weight: 60, mode: 'reps' },
            { id: '0026', sets: 3, reps: 10, weight: 50, mode: 'reps' },
          ] }],
        })
        act(P, { type: 'begin', routineId: 'r-push', bw: 80 })
        return P
      }
      const finishAndSync = (P, logged) => {
        for (let i = 0; i < 3; i++) act(P, { type: 'toggle', entry: logged, set: i })
        const { result } = /** @type {any} */ (act(P, { type: 'finish' }))
        expect(result.workout.entries).toHaveLength(1)
        expect(actRoutine(P, { type: 'syncFromWorkout', workoutId: result.workout.id, entries: result.routineSync.entries }).ok).toBe(true)
        return result.routineSync.changes
      }

      it('puts the replacement in the slot of the exercise it replaced', () => {
        const P = started()
        act(P, { type: 'replaceExercise', entry: 0, exId: '0028', target: { sets: 4, reps: 12, weight: 30 } })
        expect(finishAndSync(P, 1)).toEqual([{ kind: 'replaced', ids: ['0025', '0028'] }])
        expect(P.routines[0].ex.map(e => [e.id, e.sets])).toEqual([['0028', 4], ['0026', 3]])
      })

      it('adds an added exercise with its planned sets and its note', () => {
        const P = started()
        act(P, { type: 'addExercise', exId: '0028', target: { sets: 4, reps: 12, weight: 30, notes: 'seat at 4' } })
        expect(finishAndSync(P, 0)).toEqual([{ kind: 'added', ids: ['0028'] }])
        expect(P.routines[0].ex.map(e => [e.id, e.sets, e.notes])).toEqual([['0025', 3, undefined], ['0026', 3, undefined], ['0028', 4, 'seat at 4']])
      })

      it('saves a note written on a skipped exercise', () => {
        const P = started()
        act(P, { type: 'note', entry: 1, text: 'pin 8' })
        expect(finishAndSync(P, 0)).toEqual([{ kind: 'noteUpdated', ids: ['0026'] }])
        expect(P.routines[0].ex.map(e => [e.id, e.sets, e.notes])).toEqual([['0025', 3, undefined], ['0026', 3, 'pin 8']])
      })
    })

    it('keeps a skipped exercise that was never removed, alongside a post-finish addition', () => {
      const P = {
        schemaVersion: SCHEMA_VERSION, unit: 'kg', restSec: 90, workouts: [], exWeights: {}, bodyweight: [], week: {}, dayPlan: {},
        routines: [{ id: 'r-push', name: 'Push Day', ex: [
          { id: '0025', sets: 3, reps: 8, weight: 60, mode: 'reps' },
          { id: '0026', sets: 3, reps: 10, weight: 50, mode: 'reps' },
        ] }],
      }
      act(P, { type: 'begin', routineId: 'r-push', bw: 80 })
      act(P, { type: 'addSet', entry: 0 })
      for (let i = 0; i < 4; i++) act(P, { type: 'toggle', entry: 0, set: i })
      const { result } = act(P, { type: 'finish' })

      actRoutine(P, { type: 'addExercise', routineId: 'r-push', exId: '0027', target: { sets: 2, reps: 12, weight: 15 } })
      const res = actRoutine(P, { type: 'syncFromWorkout', workoutId: result.workout.id, entries: result.routineSync.entries })
      expect(res.ok).toBe(true)
      expect(P.routines[0].ex.map(e => e.id)).toEqual(['0025', '0026', '0027'])
      expect(P.routines[0].ex[0].sets).toBe(4)
      expect(P.routines[0].ex[1]).toMatchObject({ sets: 3, reps: 10, weight: 50 })
    })
  })

  describe('actRoutine: replaceExercise (sheet update with same exercise id)', () => {
    it('updates configuration of an existing exercise in place, applying defaultConfig and sanitizing notes', () => {
      const res = actRoutine(S, {
        type: 'replaceExercise',
        routineId: 'r-push',
        index: 0,
        exId: '0025',
        target: { sets: 5, weight: 70, notes: '  wrist wraps on  ' },
      })
      expect(res.ok).toBe(true)
      expect(S.routines[0].ex[0].id).toBe('0025')
      expect(S.routines[0].ex[0].sets).toBe(5)
      expect(S.routines[0].ex[0].reps).toBe(10)
      expect(S.routines[0].ex[0].weight).toBe(70)
      expect(S.routines[0].ex[0].mode).toBe('reps')
      expect(S.routines[0].ex[0].notes).toBe('wrist wraps on')

      actRoutine(S, {
        type: 'replaceExercise',
        routineId: 'r-push',
        index: 0,
        exId: '0025',
        target: { notes: '   ' },
      })
      expect(S.routines[0].ex[0].notes).toBeUndefined()
    })

    it('replaces the entry with target and defaultConfig, preserving sg and notes', () => {
      S.routines[0].ex[0].group = 'sg-a'
      S.routines[0].ex[1].group = 'sg-a'
      S.routines[0].ex[0].side = true
      S.routines[0].ex[0].rest = 150
      S.routines[0].ex[0].rowId = 'row-bench'

      const res = actRoutine(S, {
        type: 'replaceExercise',
        routineId: 'r-push',
        index: 0,
        exId: '0025',
        target: { sets: 4, weight: 65, notes: 'New cue' },
      })

      expect(res.ok).toBe(true)
      expect(S.routines[0].ex[0]).toEqual({
        id: '0025',
        ...defaultConfig('0025', catalogueOf([])),
        sets: 4,
        weight: 65,
        group: 'sg-a',
        notes: 'New cue',
        rowId: 'row-bench',
      })
    })

    it('defaults exId to existing exercise id when command.exId is omitted', () => {
      const res = actRoutine(S, {
        type: 'replaceExercise',
        routineId: 'r-push',
        index: 0,
        target: { sets: 5, reps: 8, weight: 70 },
      })
      expect(res.ok).toBe(true)
      expect(S.routines[0].ex[0].id).toBe('0025')
      expect(S.routines[0].ex[0].sets).toBe(5)
      expect(S.routines[0].ex[0].reps).toBe(8)
      expect(S.routines[0].ex[0].weight).toBe(70)
    })

    it('ignores any id passed inside target object', () => {
      const res = actRoutine(S, {
        type: 'replaceExercise',
        routineId: 'r-push',
        index: 0,
        exId: '0025',
        target: { id: '9999', sets: 4, weight: 65 },
      })
      expect(res.ok).toBe(true)
      expect(S.routines[0].ex[0].id).toBe('0025')
    })

    it('returns { ok: false } when exId is missing and existing entry has no id', () => {
      S.routines[0].ex[0] = {}
      expect(actRoutine(S, { type: 'replaceExercise', routineId: 'r-push', index: 0 }).ok).toBe(false)
    })

    it('replaces with a registered custom exercise', () => {
      S.customEx = [customLift]
      const res = actRoutine(S, { type: 'replaceExercise', routineId: 'r-push', index: 0, exId: 'c-custom' })
      expect(res.ok).toBe(true)
      expect(S.routines[0].ex[0].id).toBe('c-custom')
    })

    it('keeps an unknown current exercise when replace omits the id', () => {
      S.routines[0].ex[0] = { id: 'deleted-custom', sets: 3, reps: 8, weight: 60, mode: 'reps' }
      const res = actRoutine(S, {
        type: 'replaceExercise',
        routineId: 'r-push',
        index: 0,
        target: { sets: 5, weight: 70 },
      })
      expect(res.ok).toBe(true)
      expect(S.routines[0].ex[0].id).toBe('deleted-custom')
      expect(S.routines[0].ex[0].sets).toBe(5)
      expect(S.routines[0].ex[0].weight).toBe(70)
    })
  })

  describe('a refused command', () => {
    it.each([
      ['addExercise with no id', { type: 'addExercise', routineId: 'r-push' }],
      ['addExercise with an unknown id', { type: 'addExercise', routineId: 'r-push', exId: 'no-such-exercise' }],
      ['addExercise with an id the index only inherits', { type: 'addExercise', routineId: 'r-push', exId: 'constructor' }],
      ['replaceExercise with an unknown id', { type: 'replaceExercise', routineId: 'r-push', index: 0, exId: 'no-such-exercise' }],
      ['replaceExercise with an id the index only inherits', { type: 'replaceExercise', routineId: 'r-push', index: 0, exId: 'constructor' }],
    ])('%s leaves the Routine unchanged', (_, command) => {
      const before = structuredClone(S)
      expect(actRoutine(S, command)).toStrictEqual({ ok: false })
      expect(S).toStrictEqual(before)
    })
  })

  describe('actRoutine error handling', () => {
    it('throws only on unknown command type', () => {
      expect(() => actRoutine(S, { type: 'unrecognized_cmd' })).toThrow(/Unknown Routine command/)
      expect(() => actRoutine(S, { type: 'updateExercise' })).toThrow(/Unknown Routine command/)
    })

    it('gracefully returns { ok: false } for null state or missing routines', () => {
      expect(actRoutine(null, { type: 'delete', routineId: 'r-push' }).ok).toBe(false)
      expect(actRoutine({ schemaVersion: SCHEMA_VERSION }, { type: 'delete', routineId: 'r-push' }).ok).toBe(false)
      expect(actRoutine({ schemaVersion: SCHEMA_VERSION, routines: null }, { type: 'delete', routineId: 'r-push' }).ok).toBe(false)
    })
  })

  describe('routineView(routine)', () => {
    it('derives isLinkedPrev, inSuperset, isFirstInSuperset and hasNote for each entry', () => {
      const routine = {
        id: 'r1',
        name: 'Upper',
        ex: [
          { id: '0001', group: 'sg-1', notes: 'First exercise note' },
          { id: '0002', group: 'sg-1', notes: '   ' },
          { id: '0003' },
        ],
      }

      const view = routineView(routine)
      expect(view.entries).toHaveLength(3)

      expect(view.entries[0].id).toBe('0001')
      expect(view.entries[0].isLinkedPrev).toBe(false)
      expect(view.entries[0].inSuperset).toBe(true)
      expect(view.entries[0].isFirstInSuperset).toBe(true)
      expect(view.entries[0].hasNote).toBe(true)

      expect(view.entries[1].id).toBe('0002')
      expect(view.entries[1].isLinkedPrev).toBe(true)
      expect(view.entries[1].inSuperset).toBe(true)
      expect(view.entries[1].isFirstInSuperset).toBe(false)
      expect(view.entries[1].hasNote).toBe(false)

      expect(view.entries[2].id).toBe('0003')
      expect(view.entries[2].isLinkedPrev).toBe(false)
      expect(view.entries[2].inSuperset).toBe(false)
      expect(view.entries[2].isFirstInSuperset).toBe(false)
      expect(view.entries[2].hasNote).toBe(false)
    })

    it('handles nullish routine gracefully', () => {
      const view = routineView(null)
      expect(view).toEqual({ entries: [] })
    })
  })
})

describe('editing a Routine during an Active workout', () => {
  it('leaves the Active workout as it was', () => {
    const S = {
      schemaVersion: SCHEMA_VERSION, unit: 'kg', restSec: 90, workouts: [], exWeights: {}, bodyweight: [], week: {}, dayPlan: {},
      routines: [{
        id: 'r-push', name: 'Push Day', ex: [
          { id: '0025', sets: 3, reps: 8, weight: 60, mode: 'reps', group: 's1', notes: 'Bench cue' },
          { id: '0026', sets: 3, reps: 10, weight: 50, mode: 'reps', group: 's1' },
          { id: '0027', sets: 3, reps: 12, weight: 15, mode: 'reps' },
        ],
      }],
    }
    act(S, { type: 'begin', routineId: 'r-push', bw: 80 })
    const before = structuredClone(S.active)

    actRoutine(S, { type: 'replaceExercise', routineId: 'r-push', index: 2, target: { sets: 5, reps: 5, weight: 20, notes: 'New cue' } })
    actRoutine(S, { type: 'removeExercise', routineId: 'r-push', index: 0 })
    actRoutine(S, { type: 'toggleSuperset', routineId: 'r-push', index: 0 })
    actRoutine(S, { type: 'rename', routineId: 'r-push', name: 'Pull Day' })

    expect(S.active).toStrictEqual(before)
  })
})

describe('actRoutine: what a command may touch', () => {
  const row = (id, group) => ({ id, sets: 3, reps: 8, weight: 20, mode: 'reps', ...(group ? { group } : {}) })
  const profile = () => ({
    schemaVersion: SCHEMA_VERSION,
    routines: [
      { id: 'r-a', name: 'A', icon: 'x', ex: [row('0025'), row('0026'), row('0027')] },
      { id: 'r-bare', name: 'Bare' },
    ],
  })

  it.each([null, { schemaVersion: SCHEMA_VERSION }])('refuses every Routine command on a Profile that is %j', S => {
    for (const command of [
      { type: 'create' },
      { type: 'import', routine: { name: 'X' } },
      { type: 'delete', routineId: 'r-a' },
      { type: 'rename', routineId: 'r-a', name: 'N' },
      { type: 'setGlyph', routineId: 'r-a', icon: 'y' },
      { type: 'setProgression', routineId: 'r-a', prog: 'double' },
      { type: 'removeExercise', routineId: 'r-a', index: 0 },
      { type: 'moveExercise', routineId: 'r-a', index: 0, dir: 1 },
      { type: 'toggleSuperset', routineId: 'r-a', index: 0 },
    ]) {
      expect(actRoutine(S, command), command.type).toStrictEqual({ ok: false })
    }
  })

  it('purges from a Profile that has no Routine list without throwing', () => {
    expect(actRoutine(null, { type: 'purgeExercise', exId: '0025' })).toStrictEqual({ ok: true })
    expect(actRoutine({ schemaVersion: SCHEMA_VERSION }, { type: 'purgeExercise', exId: '0025' })).toStrictEqual({ ok: true })
  })

  it('refuses a command that names no Routine, even when a stored Routine has no id', () => {
    const S = { schemaVersion: SCHEMA_VERSION, routines: [{ name: 'No id', ex: [row('0025')] }] }
    expect(actRoutine(S, { type: 'rename', name: 'Renamed' })).toStrictEqual({ ok: false })
    expect(S.routines[0].name).toBe('No id')
  })

  it.each([
    ['removeExercise', { index: 0 }],
    ['moveExercise', { index: 0, dir: 1 }],
    ['replaceExercise', { index: 0, exId: '0026' }],
    ['toggleSuperset', { index: 0 }],
  ])('%s refuses an unknown Routine and a Routine with no exercise list', (type, rest) => {
    const S = profile()
    expect(actRoutine(S, { type, routineId: 'ghost', ...rest })).toStrictEqual({ ok: false })
    expect(actRoutine(S, { type, routineId: 'r-bare', ...rest })).toStrictEqual({ ok: false })
    expect(S.routines[1]).toStrictEqual({ id: 'r-bare', name: 'Bare' })
  })

  it('throws a named error for a missing or unknown command', () => {
    expect(() => actRoutine(profile(), undefined)).toThrow('Unknown Routine command')
    expect(() => actRoutine(profile(), { type: 'nope' })).toThrow('Unknown Routine command: nope')
  })

  it('answers a command with no result as exactly { ok: true }', () => {
    expect(actRoutine(profile(), { type: 'rename', routineId: 'r-a', name: 'N' })).toStrictEqual({ ok: true })
  })

  it('tidies only the Routine it changed', () => {
    const S = profile()
    S.routines.push({ id: 'r-b', name: 'B', icon: 'x', ex: [row('0025', 'sg-lone'), row('0026')] })
    actRoutine(S, { type: 'rename', routineId: 'r-a', name: 'N' })
    expect(S.routines[2].ex[0].group).toBe('sg-lone')
  })

  describe('removeExercise and replaceExercise index', () => {
    it.each([-1, 3, '0', undefined])('removeExercise refuses index %j and removes nothing', index => {
      const S = profile()
      expect(actRoutine(S, { type: 'removeExercise', routineId: 'r-a', index })).toStrictEqual({ ok: false })
      expect(S.routines[0].ex.map(e => e.id)).toEqual(['0025', '0026', '0027'])
    })

    it('removeExercise removes the last exercise', () => {
      const S = profile()
      expect(actRoutine(S, { type: 'removeExercise', routineId: 'r-a', index: 2 }).ok).toBe(true)
      expect(S.routines[0].ex.map(e => e.id)).toEqual(['0025', '0026'])
    })

    it.each([-1, 3, '0', undefined])('replaceExercise refuses index %j and adds nothing', index => {
      const S = profile()
      expect(actRoutine(S, { type: 'replaceExercise', routineId: 'r-a', index, exId: '0027' })).toStrictEqual({ ok: false })
      expect(S.routines[0].ex.map(e => e.id)).toEqual(['0025', '0026', '0027'])
    })
  })

  describe('moveExercise', () => {
    const ids = S => S.routines[0].ex.map(e => e.id)

    it.each([
      ['a non-number index', { index: '1', dir: 1 }],
      ['a non-number direction', { index: 1, dir: '1' }],
      ['no direction', { index: 1 }],
      ['no index', { dir: 1 }],
      ['an index below the list', { index: -1, dir: 1 }],
      ['an index past the end', { index: 3, dir: -1 }],
      ['a move above the first row', { index: 0, dir: -1 }],
      ['a move below the last row', { index: 2, dir: 1 }],
    ])('refuses %s and leaves the order', (_, rest) => {
      const S = profile()
      expect(actRoutine(S, { type: 'moveExercise', routineId: 'r-a', ...rest })).toStrictEqual({ ok: false })
      expect(ids(S)).toEqual(['0025', '0026', '0027'])
    })

    it('moves a row up into the first place and down into the last', () => {
      const S = profile()
      expect(actRoutine(S, { type: 'moveExercise', routineId: 'r-a', index: 1, dir: -1 }).ok).toBe(true)
      expect(ids(S)).toEqual(['0026', '0025', '0027'])
      expect(actRoutine(S, { type: 'moveExercise', routineId: 'r-a', index: 1, dir: 1 }).ok).toBe(true)
      expect(ids(S)).toEqual(['0026', '0027', '0025'])
    })
  })

  describe('toggleSuperset', () => {
    const groups = S => S.routines[0].ex.map(e => e.group)

    it.each([-1, 2, '0', undefined])('refuses index %j', index => {
      const S = profile()
      expect(actRoutine(S, { type: 'toggleSuperset', routineId: 'r-a', index })).toStrictEqual({ ok: false })
      expect(groups(S)).toEqual([undefined, undefined, undefined])
    })

    it('pairs a row with the neighbour of a superset it is not in', () => {
      const S = profile()
      S.routines[0].ex = [row('0025', 'g1'), row('0026', 'g1'), row('0027')]
      actRoutine(S, { type: 'toggleSuperset', routineId: 'r-a', index: 1 })
      expect(groups(S)).toEqual(['g1', 'g1', 'g1'])
    })

    it('joins two different supersets instead of splitting them', () => {
      const S = profile()
      S.routines[0].ex = [row('0025', 'g1'), row('0026', 'g1'), row('0027', 'g2'), row('0025', 'g2')]
      actRoutine(S, { type: 'toggleSuperset', routineId: 'r-a', index: 1 })
      expect(new Set(groups(S)).size).toBe(1)
      expect(groups(S)[0]).toBeTruthy()
    })
  })

  describe('replaceExercise group and notes', () => {
    const groups = S => S.routines[0].ex.map(e => e.group)

    it('lets the new target set a group over the old one', () => {
      const S = profile()
      S.routines[0].ex = [row('0025', 'g1'), row('0026', 'g1'), row('0027', 'g2')]
      actRoutine(S, { type: 'replaceExercise', routineId: 'r-a', index: 1, target: { group: 'g2' } })
      expect(groups(S)).toEqual([undefined, 'g2', 'g2'])
    })

    it('keeps the old row id, and gives a row that had none a fresh one', () => {
      const S = profile()
      S.routines[0].ex[0].rowId = 'row-keep'
      actRoutine(S, { type: 'replaceExercise', routineId: 'r-a', index: 0, target: { reps: 5 } })
      actRoutine(S, { type: 'replaceExercise', routineId: 'r-a', index: 1, target: { reps: 5 } })
      expect(S.routines[0].ex[0].rowId).toBe('row-keep')
      expect(S.routines[0].ex[1].rowId).toEqual(expect.any(String))
      expect(S.routines[0].ex[1].rowId).not.toBe('')
    })

    it('writes no note key when there is no note, and no group key when there is no group', () => {
      const S = profile()
      const added = actRoutine(S, { type: 'addExercise', routineId: 'r-a', exId: '0025', target: { notes: '   ' } })
      const replaced = actRoutine(S, { type: 'replaceExercise', routineId: 'r-a', index: 0, target: { notes: '' } })
      for (const result of [added.result, replaced.result]) {
        expect(result).not.toHaveProperty('notes')
        expect(result).not.toHaveProperty('group')
      }
    })

  })

  describe('syncFromWorkout', () => {
    it('refuses when the Workout or its Routine is missing', () => {
      const S = profile()
      S.workouts = [{ id: 'w1', routineId: 'r-gone', entries: [{ id: '0027', target: { sets: 3 }, sets: [{ weight: 20, r: 8, done: true, phase: 'work' }] }] }]
      expect(actRoutine(S, { type: 'syncFromWorkout', workoutId: 'w1', entries: S.workouts[0].entries })).toStrictEqual({ ok: false })
      expect(actRoutine(S, { type: 'syncFromWorkout' })).toStrictEqual({ ok: false })
      expect(S.routines[0].ex).toHaveLength(3)
    })
  })
})

describe('routineView: superset links', () => {
  it('links a row to the one above only when both carry the same group', () => {
    const { entries } = routineView({
      ex: [
        { id: 'a' }, { id: 'b' },
        { id: 'c', group: 'g1' }, { id: 'd', group: 'g1' },
        { id: 'e', group: 'g2' }, { id: 'f' },
      ],
    })
    expect(entries.map(e => e.isLinkedPrev)).toEqual([false, false, false, true, false, false])
  })

  it('does not link the first row, even when it has a group', () => {
    expect(routineView({ ex: [{ id: 'a', group: 'g1' }] }).entries[0].isLinkedPrev).toBe(false)
  })

  it('tolerates a missing row without throwing', () => {
    const { entries } = routineView({ ex: [null, { id: 'b', group: 'g1' }] })
    expect(entries[1].isLinkedPrev).toBe(false)
    expect(entries[0].hasNote).toBe(false)
  })
})
