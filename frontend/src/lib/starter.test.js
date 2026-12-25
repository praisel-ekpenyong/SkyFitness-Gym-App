import { describe, it, expect } from 'vitest'
import { applyStarterPlan } from './starter.ts'
import { catalogueOf } from './catalogue.ts'
import { SCHEMA_VERSION } from './profile/index.ts'

const builtIns = catalogueOf([])

describe('applyStarterPlan — the write seam', () => {
  it('pushes three routines and assigns Mon/Wed/Fri through the schedule seam', () => {
    const S = { schemaVersion: SCHEMA_VERSION, routines: [], week: {} }
    const [push, pull, legs] = applyStarterPlan(S)

    expect(S.routines.length).toBe(3)
    expect(S.routines.map(r => r.id)).toEqual([push, pull, legs])
    expect(S.week).toEqual({ 1: push, 3: pull, 5: legs })
  })

  it('guarantees referential integrity and valid defaults against the shipped exercise catalogue', () => {
    const S = { schemaVersion: SCHEMA_VERSION, routines: [], week: {} }
    applyStarterPlan(S)
    expect(S.routines.map(r => [r.name, r.icon])).toEqual([['Push Day', 'barbell'], ['Pull Day', 'pullup'], ['Leg Day', 'legs']])
    S.routines.forEach(routine => {
      expect(routine.ex.length).toBeGreaterThanOrEqual(5)
      routine.ex.forEach(e => {
        expect(e.sets).toBeGreaterThanOrEqual(1)
        expect(e.reps).toBeGreaterThanOrEqual(1)
        const item = builtIns.get(e.id)
        expect(item, `Starter exercise ID ${e.id} in "${routine.name}" must exist in EXIDX`).toBeDefined()
        expect(typeof item.name).toBe('string')
        expect(item.name.length).toBeGreaterThan(0)
      })
    })
  })

  it('puts the routines back on their days when loaded again, and adds no copies', () => {
    const S = /** @type {any} */ ({ schemaVersion: SCHEMA_VERSION, routines: [], week: {} })
    const first = applyStarterPlan(S)
    S.routines[0].ex.pop()
    S.week = { 2: first[0] }
    expect(applyStarterPlan(S)).toEqual(first)
    expect(S.routines).toHaveLength(3)
    expect(S.week).toMatchObject({ 1: first[0], 3: first[1], 5: first[2] })
  })

  it('adds only the routine that is gone, and never takes another routine of the same name', () => {
    const S = /** @type {any} */ ({ schemaVersion: SCHEMA_VERSION, routines: [], week: {} })
    const [push, , legs] = applyStarterPlan(S)
    S.routines[1].ex = [{ id: '0025', sets: 3, reps: 5 }]
    const mine = S.routines[1].id
    const [pushAgain, pull, legsAgain] = applyStarterPlan(S)
    expect([pushAgain, legsAgain]).toEqual([push, legs])
    expect(pull).not.toBe(mine)
    expect(S.routines).toHaveLength(4)
  })

  it('prefers the copy that is on the week when there are several', () => {
    const S = /** @type {any} */ ({ schemaVersion: SCHEMA_VERSION, routines: [], week: {} })
    const [push] = applyStarterPlan(S)
    S.routines.unshift({ ...structuredClone(S.routines[0]), id: 'old-push' })
    expect(applyStarterPlan(S)[0]).toBe(push)
  })

  it('builds every row the way a hand-built Routine row is built', () => {
    const S = { schemaVersion: SCHEMA_VERSION, routines: [], week: {} }
    applyStarterPlan(S)
    S.routines.flatMap(r => r.ex).forEach(e => {
      expect(e).toEqual({ id: e.id, sets: e.sets, reps: e.reps, weight: 0, mode: 'reps', rowId: expect.any(String) })
    })
    expect(new Set(S.routines.flatMap(r => r.ex.map(e => e.rowId))).size).toBe(S.routines.flatMap(r => r.ex).length)
    expect(S.routines.map(r => [r.name, r.icon])).toEqual([['Push Day', 'barbell'], ['Pull Day', 'pullup'], ['Leg Day', 'legs']])
  })

  it('boots cleanly on a missing routines list, the way a draft store can arrive', () => {
    const S = { schemaVersion: SCHEMA_VERSION, week: {} }
    expect(applyStarterPlan(S)).toHaveLength(3)
    expect(S.routines).toHaveLength(3)
  })

  it('returns empty ids and assigns no weekdays when the Routine list is not a list, as a corrupted stored Profile can arrive', () => {
    const S = { schemaVersion: SCHEMA_VERSION, routines: 'nope', week: {} }
    expect(applyStarterPlan(S)).toEqual(['', '', ''])
    expect(S.week).toEqual({})
  })

  it('leaves overrides and other weekdays alone', () => {
    const S = { schemaVersion: SCHEMA_VERSION, routines: [], week: { 0: 'r-something' }, dayPlan: { '2026-01-12': 'rest' } }
    applyStarterPlan(S)
    expect(S.week[0]).toBe('r-something')
    expect(S.week[2]).toBeUndefined()
    expect(S.week[6]).toBeUndefined()
    expect(S.dayPlan).toEqual({ '2026-01-12': 'rest' })
  })
})
