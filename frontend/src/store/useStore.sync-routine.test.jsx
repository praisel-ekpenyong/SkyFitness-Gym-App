// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { useStore } from './useStore.ts'
import { DEF } from '../lib/profile/index.ts'

const doneSets = n => Array.from({ length: n }, () => ({ weight: 50, r: 8, done: true, phase: 'work' }))

describe('useStore.actRoutine syncFromWorkout', () => {
  beforeEach(() => {
    useStore.setState({
      S: {
        ...DEF,
        routines: [
          { id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 3 }] },
          { id: 'r2', name: 'Pull', ex: [{ id: '0027', sets: 3 }] },
        ],
        workouts: [{
          id: 'w1', routineId: 'r1',
          entries: [
            { id: '0025', target: { id: '0025', sets: 3 }, sets: doneSets(4) },
            { id: '0026', target: { id: '0026', sets: 3 }, sets: doneSets(3) },
          ],
        }],
      },
    })
  })

  it('mutates target routine ex array in store state and returns true', () => {
    const res = useStore.getState().actRoutine({ type: 'syncFromWorkout', workoutId: 'w1', entries: useStore.getState().S.workouts[0].entries })
    expect(res.ok).toBe(true)

    const routine = useStore.getState().S.routines.find(r => r.id === 'r1')
    expect(routine.ex.map(({ rowId, ...rest }) => rest)).toEqual([
      { id: '0025', sets: 4 },
      { id: '0026', sets: 3 },
    ])
    expect(routine.ex.every(e => typeof e.rowId === 'string' && e.rowId)).toBe(true)

    const routine2 = useStore.getState().S.routines.find(r => r.id === 'r2')
    expect(routine2.ex).toEqual([{ id: '0027', sets: 3 }])
  })

  it('safely returns false and leaves routines untouched when workout is not found', () => {
    const res = useStore.getState().actRoutine({ type: 'syncFromWorkout', workoutId: 'w-unknown', entries: useStore.getState().S.workouts[0].entries })
    expect(res.ok).toBe(false)

    expect(useStore.getState().S.routines[0].ex).toEqual([{ id: '0025', sets: 3 }])
  })
})
