import { describe, it, expect } from 'vitest'
import { recapDelta } from './recap-delta.ts'

const AHEAD = 'ahead'
const BEHIND = 'behind'
const LEVEL = 'level'
const NBSP = '\u00a0'

describe('recapDelta', () => {
  it('shows no delta for the month under way', () => {
    expect(recapDelta({ deltas: { vol: 500 }, prev: { vol: 0 } }, 'vol', 'kg', true)).toBeNull()
  })

  it('shows no delta when the change is missing for the metric', () => {
    expect(recapDelta({ deltas: { vol: null }, prev: { vol: 1000 } }, 'vol', 'kg', false)).toBeNull()
    expect(recapDelta({ prev: { vol: 1000 } }, 'vol', 'kg', false)).toBeNull()
  })

  it('reads a volume change against a previous month of zero as kilograms gained', () => {
    expect(recapDelta({ deltas: { vol: 500 }, prev: { vol: 0 } }, 'vol', 'kg', false))
      .toEqual({ label: `+500${NBSP}kg`, tone: AHEAD })
  })

  it('reads a volume change with no previous figure as kilograms, in the profile unit', () => {
    expect(recapDelta({ deltas: { vol: 500 }, prev: { vol: null } }, 'vol', 'lb', false))
      .toEqual({ label: `+500${NBSP}lb`, tone: AHEAD })
    expect(recapDelta({ deltas: { vol: 500 } }, 'vol', 'kg', false))
      .toEqual({ label: `+500${NBSP}kg`, tone: AHEAD })
  })

  it('reads a lost volume as kilograms lost', () => {
    expect(recapDelta({ deltas: { vol: -550 }, prev: { vol: null } }, 'vol', 'kg', false))
      .toEqual({ label: `\u2212550${NBSP}kg`, tone: BEHIND })
  })

  it('reads a duration change against no previous figure as time', () => {
    expect(recapDelta({ deltas: { durationMs: 45 * 60000 }, prev: { durationMs: null } }, 'durationMs', 'kg', false))
      .toEqual({ label: '+45 min', tone: AHEAD })
  })

  it('reads a zero duration change against no previous figure as a dash', () => {
    expect(recapDelta({ deltas: { durationMs: 0 }, prev: { durationMs: 0 } }, 'durationMs', 'kg', false))
      .toEqual({ label: '\u2014', tone: LEVEL })
  })

  it('reads a count change against no previous figure as a plain signed count', () => {
    expect(recapDelta({ deltas: { sets: 6 }, prev: { sets: null } }, 'sets', 'kg', false))
      .toEqual({ label: '+6', tone: AHEAD })
    expect(recapDelta({ deltas: { workouts: -1 }, prev: { workouts: 0 } }, 'workouts', 'kg', false))
      .toEqual({ label: '\u22121', tone: BEHIND })
  })

  it('reads a change against a nonzero previous figure as a rounded percent', () => {
    expect(recapDelta({ deltas: { workouts: 33.4 }, prev: { workouts: 3 } }, 'workouts', 'kg', false))
      .toEqual({ label: '+33%', tone: AHEAD })
    expect(recapDelta({ deltas: { workouts: 33.5 }, prev: { workouts: 3 } }, 'workouts', 'kg', false))
      .toEqual({ label: '+34%', tone: AHEAD })
  })

  it('reads a fall against a nonzero previous figure as a negative percent', () => {
    expect(recapDelta({ deltas: { sets: -50.4 }, prev: { sets: 12 } }, 'sets', 'kg', false))
      .toEqual({ label: '\u221250%', tone: BEHIND })
  })

  it('reads no change against a nonzero previous figure as an unsigned level percent', () => {
    expect(recapDelta({ deltas: { vol: 0 }, prev: { vol: 1000 } }, 'vol', 'kg', false))
      .toEqual({ label: '0%', tone: LEVEL })
  })
})
