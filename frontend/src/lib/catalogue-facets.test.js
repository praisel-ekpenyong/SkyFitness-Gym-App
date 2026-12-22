import { describe, expect, it } from 'vitest'
import { BODYPARTS, EXIDX } from './exercises.ts'
import { FILTER_MUSCLES, bodypartForMuscle, matchesMuscleFilter, primaryMuscleOf, secondaryMusclesOf } from './muscles.ts'

const builtins = Object.values(EXIDX)

describe('catalogue facets stay in sync with the muscle filters', () => {
  it('every built-in exercise has a primary muscle the filters offer', () => {
    const missing = builtins
      .filter(exercise => {
        const primary = primaryMuscleOf(exercise)
        return !primary || !FILTER_MUSCLES.includes(primary)
      })
      .map(exercise => exercise.id)
    expect(missing).toEqual([])
  })

  it('every built-in exercise matches its own primary muscle filter', () => {
    const missing = builtins
      .filter(exercise => !matchesMuscleFilter(exercise, primaryMuscleOf(exercise)))
      .map(exercise => exercise.id)
    expect(missing).toEqual([])
  })

  it('every secondary muscle is a filter option', () => {
    const missing = builtins
      .flatMap(exercise => secondaryMusclesOf(exercise).map(muscle => [exercise.id, muscle]))
      .filter(([, muscle]) => !FILTER_MUSCLES.includes(muscle))
    expect(missing).toEqual([])
  })

  it('the bodypart fallback primary is a filter option for every bodypart', () => {
    const missing = BODYPARTS
      .map(bodyPart => [bodyPart, primaryMuscleOf({ bodyPart })])
      .filter(([, primary]) => !primary || !FILTER_MUSCLES.includes(primary))
    expect(missing).toEqual([])
  })

  it('every filter muscle maps to a catalogue bodypart', () => {
    const missing = FILTER_MUSCLES.filter(muscle => !BODYPARTS.includes(bodypartForMuscle(muscle)))
    expect(missing).toEqual([])
  })
})
