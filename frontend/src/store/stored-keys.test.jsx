// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { createStore } from './useStore.js'
import { fakeStorage } from '../test/fake-storage.js'

const done = {
  id: 'w0', date: '2026-11-01', start: 1, end: 2, name: 'Push', routineId: null, bw: null,
  entries: [{ id: 'a', group: 'g1', sets: [{ weight: 50, r: 8, done: true }] }],
}

describe('the store writes the stored key names', () => {
  it('saves short keys through the storage, from an in-memory Profile', () => {
    const { storage, writes } = fakeStorage()
    const store = createStore(storage)
    store.setState({
      S: {
        ...store.getState().S,
        workouts: [done],
        bodyweight: [{ date: '2026-11-01', weight: 80 }],
        customEx: [{ id: 'c1', name: 'Fly', bodyPart: 'chest' }],
      },
    })
    store.getState().actProfile({ type: 'setField', field: 'sound', value: false })
    storage.flush()

    const onDisk = writes.at(-1)
    expect(onDisk.workouts[0]).toMatchObject({ d: '2026-11-01', name: 'Push' })
    expect(onDisk.workouts[0].entries[0]).toMatchObject({ sg: 'g1' })
    expect(onDisk.workouts[0].entries[0].sets[0]).toMatchObject({ w: 50, r: 8 })
    expect(onDisk.bodyweight[0]).toMatchObject({ d: '2026-11-01', w: 80 })
    expect(onDisk.customEx[0]).toMatchObject({ n: 'Fly', bp: 'chest' })
    expect(store.getState().S.workouts[0].date).toBe('2026-11-01')
  })

  it('reads them back as in-memory names on the next boot', async () => {
    const { storage, writes } = fakeStorage()
    const first = createStore(storage)
    first.setState({ S: { ...first.getState().S, workouts: [done] } })
    first.getState().actProfile({ type: 'setField', field: 'sound', value: false })
    storage.flush()
    const second = createStore(fakeStorage({ read: async () => writes.at(-1) }).storage)
    await second.getState().boot()
    expect(second.getState().S.workouts[0].entries[0].sets[0].weight).toBe(50)
    expect(second.getState().S.workouts[0].date).toBe('2026-11-01')
  })
})
