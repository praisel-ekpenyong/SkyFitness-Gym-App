import { describe, expect, it } from 'vitest'
import { bestUnweighted, effectiveSetsText, exerciseHeadline, exerciseMetrics, fatigueLabel, streakUnit, topSetPoints, untrainedText } from './stats.ts'

/** @returns {import('./stats.ts').ExerciseStats} */
const lift = (patch = {}) => /** @type {any} */ ({ mode: 'reps', unit: 'kg', best: 80, peak: 75, e1rmPoints: [], e1rmBest: null, effort: null, points: [], ...patch })
const curve = { hasCurve: true, points: [] }

describe('streakUnit', () => {
  it('is singular for exactly one week', () => {
    expect([0, 1, 2].map(streakUnit)).toEqual(['weeks', 'week', 'weeks'])
  })
})

describe('muscle readings', () => {
  it('says what a muscle without sets lacks', () => {
    expect(untrainedText(false)).toBe('not trained')
    expect(untrainedText(true)).toBe('no hard sets')
    expect(effectiveSetsText(0, true)).toBe('no hard sets')
  })

  it('reads effective sets with a decimal, whole numbers too', () => {
    expect(effectiveSetsText(4, false)).toBe('4.0 effective sets')
    expect(effectiveSetsText(1.6, false)).toBe('1.6 effective sets')
  })

  it('names each recovery state', () => {
    expect(['ready', 'recovering', 'fatigued'].map(fatigueLabel)).toEqual(['Ready', 'Recovering', 'Fatigued'])
  })
})

describe('exerciseMetrics', () => {
  it('offers only the metrics the exercise has data for', () => {
    expect(exerciseMetrics(lift(), 'top').options.map(o => o.value)).toEqual(['top'])
    expect(exerciseMetrics(lift({ e1rmPoints: [{}], effort: curve }), 'top').options.map(o => o.value)).toEqual(['top', 'e1rm', 'effort'])
    expect(exerciseMetrics(lift({ effort: { hasCurve: false, points: [] } }), 'top').options.map(o => o.value)).toEqual(['top'])
  })

  it('keeps the chosen metric when offered and reads Top set otherwise', () => {
    expect(exerciseMetrics(lift({ effort: curve }), 'effort').metric).toBe('effort')
    expect(exerciseMetrics(lift(), 'effort').metric).toBe('top')
    expect(exerciseMetrics(lift(), 'e1rm').metric).toBe('top')
  })
})

describe('bestUnweighted', () => {
  it('reads reps, holds and cardio by their peak, and leaves a loaded lift to its Best', () => {
    expect(bestUnweighted(lift({ mode: 'time', unit: 's' }))).toEqual({ value: 75, unit: 's' })
    expect(bestUnweighted(lift({ unweighted: true, unit: 'reps' }))).toEqual({ value: 75, unit: 'reps' })
    expect(bestUnweighted(lift())).toBeNull()
    expect(bestUnweighted(lift({ mode: 'time', unit: 's', peak: 0 }))).toBeNull()
    expect(bestUnweighted(null)).toBeNull()
  })
})

describe('exerciseHeadline', () => {
  it('has none for the effort chart', () => {
    expect(exerciseHeadline(lift(), 'effort', 'kg')).toBeNull()
  })

  it('reads the estimate in the Profile unit', () => {
    expect(exerciseHeadline(lift({ e1rmBest: { est: 101 } }), 'e1rm', 'lb')).toMatchObject({ label: 'Best estimate', value: 101, unit: 'lb' })
  })

  it('reads a lift by its best and cardio or timed work by its peak', () => {
    expect(exerciseHeadline(lift(), 'top', 'kg')).toMatchObject({ label: 'Best', value: 80, caption: 'The chart shows your heaviest set in each workout' })
    expect(exerciseHeadline(lift({ mode: 'cardio', unit: 'km/h' }), 'top', 'kg')).toMatchObject({ label: 'Top speed', value: 75, unit: 'km/h', caption: 'The chart shows your top speed in each workout' })
    expect(exerciseHeadline(lift({ mode: 'time', unit: 's' }), 'top', 'kg')).toMatchObject({ label: 'Longest hold', value: 75, unit: 's' })
  })
})

describe('topSetPoints', () => {
  it('notes the effort of each rated point only', () => {
    const { points } = lift({ points: [{ y: 80, effort: 2 }, { y: 75, effort: null }, { y: 70, effort: 0 }] })

    expect(topSetPoints(points, 'RIR').map(p => p.note)).toEqual(['RIR 2', undefined, 'RIR 0'])
  })
})
