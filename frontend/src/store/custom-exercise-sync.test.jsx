// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from './useStore.js'
import { DEF } from '../lib/profile/index.js'
import { useUI } from './useUI.js'
import { catalogueOf } from '../lib/catalogue.js'
import { EXIDX } from '../lib/exercises.js'
import { selectExerciseStats } from '../lib/stats-selectors.js'
import { sessionMuscleDistribution } from '../lib/muscles.js'
import { __setSinksForTests, __setLocalWriteForTests, flush, LOCAL_KEY } from '../platform/storage.js'

vi.mock('../platform/sound.js', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))
vi.mock('../platform/mobile.js', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))

const cloneDef = () => JSON.parse(JSON.stringify(DEF))
const custom = (id, n) => ({ id, n, bp: 'chest', tg: 'pectorals', eq: 'cable', sm: [], st: [] })
const shownCatalogue = () => catalogueOf(useStore.getState().S.customEx)

/** Another tab writes this Profile to local storage. */
const otherTabWrites = profile =>
  window.dispatchEvent(new StorageEvent('storage', { key: LOCAL_KEY, newValue: JSON.stringify(profile) }))

beforeEach(() => {
  localStorage.clear()
  __setSinksForTests([{ id: 'fake', read: async () => null, write: () => {} }])
  __setLocalWriteForTests()
  useStore.getState().replaceState({ ...cloneDef(), customEx: [custom('c-old', 'Old Fly')] })
  useUI.setState({ toastMsg: '' })
  flush()
})

afterEach(() => {
  __setSinksForTests()
  __setLocalWriteForTests()
  flush()
})

describe('custom exercises after the Profile is replaced', () => {
  it('another tab’s custom exercises replace this tab’s', () => {
    otherTabWrites({ ...cloneDef(), customEx: [custom('c-new', 'New Press')], _ts: Date.now() + 60_000 })

    expect(shownCatalogue().name('c-new')).toBe('New Press')
    expect(shownCatalogue().has('c-old')).toBe(false)
  })

  it('a Restore shows the backup’s custom exercises and drops the old ones', async () => {
    const { restoreFromBackup } = await import('../platform/restore.js')
    restoreFromBackup({ ...cloneDef(), customEx: [custom('c-backup', 'Backup Row')] })

    expect(shownCatalogue().name('c-backup')).toBe('Backup Row')
    expect(shownCatalogue().has('c-old')).toBe(false)
  })

  it('never writes a custom exercise into the shared built-in index', () => {
    otherTabWrites({ ...cloneDef(), customEx: [custom('c-new', 'New Press')], _ts: Date.now() + 60_000 })

    expect(EXIDX['c-old']).toBeUndefined()
    expect(EXIDX['c-new']).toBeUndefined()
    expect(catalogueOf(null).has('c-new')).toBe(false)
  })

  it('gives a lib/ reading of one Profile the same answer whether or not the store has loaded another', () => {
    const NOW = Date.UTC(2026, 6, 1, 12)
    const done = { done: true, w: 20, r: 10 }
    const workout = { d: '2026-07-01', start: NOW, entries: [{ id: 'c-mine', sets: [done] }, { id: 'c-theirs', sets: [done] }] }
    const lifter = { ...cloneDef(), customEx: [custom('c-mine', 'Mine Fly')], workouts: [workout] }
    const read = () => ({
      mine: selectExerciseStats(lifter, 'c-mine', { now: NOW })?.name,
      theirs: selectExerciseStats(lifter, 'c-theirs', { now: NOW }),
      muscles: sessionMuscleDistribution(workout, catalogueOf(lifter.customEx)).map(m => m.slug),
    })
    const before = read()

    otherTabWrites({
      ...cloneDef(),
      customEx: [{ ...custom('c-mine', 'Their Curl'), tg: 'biceps' }, { ...custom('c-theirs', 'Their Row'), tg: 'lats' }],
      _ts: Date.now() + 60_000,
    })

    expect(shownCatalogue().name('c-theirs')).toBe('Their Row')
    expect(before).toEqual({ mine: 'Mine Fly', theirs: null, muscles: ['chest'] })
    expect(read()).toEqual(before)
  })
})
