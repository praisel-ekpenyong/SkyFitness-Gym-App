// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { createStore } from './useStore.js'
import { fakeStorage } from '../test/fake-storage.js'
import { LOCAL_KEY } from '../platform/storage.js'

const done = {
  id: 'w0', date: '2026-11-01', start: 1, end: 2, name: 'Push', routineId: null, bw: null,
  entries: [{ id: 'a', group: 'g1', sets: [{ weight: 50, r: 8, done: true }] }],
}

afterEach(() => localStorage.clear())

describe('the store writes the stored key names', () => {
  it('saves short keys to localStorage and to the mirror, from an in-memory Profile', () => {
    const { storage, writes } = fakeStorage()
    const store = createStore(storage)
    store.getState().update(s => {
      s.workouts = [done]
      s.bodyweight = [{ date: '2026-11-01', weight: 80 }]
      s.customEx = [{ id: 'c1', name: 'Fly', bodyPart: 'chest' }]
    })
    storage.flush()

    const onDisk = JSON.parse(localStorage.getItem(LOCAL_KEY))
    expect(onDisk.workouts[0]).toMatchObject({ d: '2026-11-01', name: 'Push' })
    expect(onDisk.workouts[0].entries[0]).toMatchObject({ sg: 'g1' })
    expect(onDisk.workouts[0].entries[0].sets[0]).toMatchObject({ w: 50, r: 8 })
    expect(onDisk.bodyweight[0]).toMatchObject({ d: '2026-11-01', w: 80 })
    expect(onDisk.customEx[0]).toMatchObject({ n: 'Fly', bp: 'chest' })
    expect(writes.at(-1).workouts[0].d).toBe('2026-11-01')
    expect(store.getState().S.workouts[0].date).toBe('2026-11-01')
  })

  it('reads them back as in-memory names on the next boot', async () => {
    const { storage } = fakeStorage()
    const first = createStore(storage)
    first.getState().update(s => { s.workouts = [done] })
    storage.flush()
    const second = createStore(fakeStorage().storage)
    await second.getState().boot()
    expect(second.getState().S.workouts[0].entries[0].sets[0].weight).toBe(50)
    expect(second.getState().S.workouts[0].date).toBe('2026-11-01')
  })
})
