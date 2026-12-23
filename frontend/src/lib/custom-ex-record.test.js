import { describe, expect, it } from 'vitest'
import { customExRecord } from './custom-ex-record.ts'
import { buildPlanBundle, parsePlan, mergePlan } from './plan-share.ts'
import { SCHEMA_VERSION } from './profile/index.ts'

describe('customExRecord', () => {
  it('keeps an empty tg and desc the draft gives, and drops stray keys', () => {
    expect(customExRecord({ id: 'c1', name: 'Zercher', bodyPart: 'upper legs', tg: '', sm: '', desc: '', junk: 1 }))
      .toEqual({ id: 'c1', name: 'Zercher', bodyPart: 'upper legs', tg: '', desc: '', eq: 'custom', custom: true })
  })

  it('omits tg and desc entirely when the draft does not give them', () => {
    const rec = customExRecord({ id: 'c1', name: 'Zercher', bodyPart: 'upper legs' })
    expect(Object.hasOwn(rec, 'tg')).toBe(false)
    expect(Object.hasOwn(rec, 'desc')).toBe(false)
  })

  it('drops empty tg and desc with dropEmpty', () => {
    expect(customExRecord({ id: 'c1', name: 'Zercher', bodyPart: 'upper legs', tg: '', sm: '', desc: '' }, { dropEmpty: true }))
      .toEqual({ id: 'c1', name: 'Zercher', bodyPart: 'upper legs', eq: 'custom', custom: true })
  })

  it('keeps tg, desc and eq, and wraps a string sm into an array', () => {
    expect(customExRecord({ id: 'c1', name: 'Zercher', bodyPart: 'chest', tg: 'chest', sm: 'triceps', desc: 'd', eq: 'barbell' }))
      .toEqual({ id: 'c1', name: 'Zercher', bodyPart: 'chest', tg: 'chest', sm: ['triceps'], desc: 'd', eq: 'barbell', custom: true })
  })
})

describe('Plan file round trip', () => {
  it('keeps every Custom exercise field, eq and custom included', () => {
    const original = { id: 'c1', name: 'Zercher', bodyPart: 'upper legs', tg: 'quadriceps', sm: ['gluteal'], desc: 'Bar in elbows', eq: 'barbell', custom: true }
    const S = { schemaVersion: SCHEMA_VERSION, routines: [{ id: 'r1', name: 'A', ex: [{ id: 'c1', sets: 3, reps: 5 }] }], customEx: [original], week: {} }
    const parsed = parsePlan(JSON.stringify(buildPlanBundle(S, 'p')))
    const into = { schemaVersion: SCHEMA_VERSION, routines: [], week: {}, customEx: [] }
    mergePlan(into, parsed)
    expect(into.customEx).toEqual([{ ...original, id: into.customEx[0].id }])
  })
})
