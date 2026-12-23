// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore, appStorage } from './useStore.js'
import { seedProfile } from '../test/seed-profile.js'
import { LOCAL_KEY } from '../test/fake-storage.js'
import { DEF, normalizeState } from '../lib/profile/index.ts'
import { useUI } from './useUI.js'
import { selectStatsOverview } from '../lib/stats-selectors.ts'
import { buildPlanBundle, parsePlan } from '../lib/plan-share.ts'
import { catalogueOf } from '../lib/catalogue.ts'

const builtIns = catalogueOf([])

vi.mock('../platform/sound.ts', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))
vi.mock('../platform/mobile.ts', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))

const NOW = new Date(2026, 6, 1, 12).getTime()
const cloneDef = () => JSON.parse(JSON.stringify(DEF))
const ranges = () => {
  const { muscles } = selectStatsOverview(useStore.getState().S, { now: NOW }).weeklyVolume
  return Object.fromEntries(Object.entries(muscles).map(([slug, m]) => [slug, { range: m.range, edited: m.edited }]))
}
const exportJSON = () => JSON.stringify(useStore.getState().S, null, 2)

beforeEach(() => {
  localStorage.clear()
  useStore.getState().replaceState(cloneDef())
  useUI.setState({ toastMsg: '' })
  appStorage.flush()
})

afterEach(() => {
  appStorage.flush()
})

describe('volume settings travel with the Profile', () => {
  it('a backup carries the training style and range edits through Restore', async () => {
    const { restoreFromBackup, resetProfile } = await import('./restore.js')
    seedProfile(s => { s.routines = [{ id: 'r1', name: 'Push', ex: [{ id: '0025' }] }] })
    useStore.getState().actProfile({ type: 'switchTrainingStyle', style: 'high' })
    useStore.getState().actProfile({ type: 'setVolumeRange', slug: 'chest', range: [6, 12] })
    const before = ranges()
    const backup = exportJSON()
    resetProfile()
    expect(ranges().chest).toEqual({ range: [10, 20], edited: false })

    restoreFromBackup(JSON.parse(backup))
    expect(ranges()).toEqual(before)
    expect(ranges().chest).toEqual({ range: [6, 12], edited: true })
    expect(ranges().lats).toEqual({ range: [14, 26], edited: false })
    appStorage.flush()
    const persisted = JSON.parse(localStorage.getItem(LOCAL_KEY))
    expect(persisted.trainingStyle).toBe('high')
    expect(persisted.volumeRanges).toEqual({ chest: [6, 12] })
  })

  it('Reset returns Standard with no edits', async () => {
    const { resetProfile } = await import('./restore.js')
    useStore.getState().actProfile({ type: 'switchTrainingStyle', style: 'low' })
    useStore.getState().actProfile({ type: 'setVolumeRange', slug: 'biceps', range: [1, 5] })
    resetProfile()
    const S = useStore.getState().S
    expect(S.trainingStyle).toBe('standard')
    expect(S.volumeRanges).toEqual({})
    expect(ranges().biceps).toEqual({ range: [8, 18], edited: false })
  })

  it('the plan file never carries them, and importing a plan leaves the lifter\'s own alone', () => {
    seedProfile(s => { s.routines = [{ id: 'r1', name: 'Push', ex: [{ id: '0025' }] }] })
    useStore.getState().actProfile({ type: 'switchTrainingStyle', style: 'high' })
    useStore.getState().actProfile({ type: 'setVolumeRange', slug: 'chest', range: [6, 12] })
    const bundle = buildPlanBundle(useStore.getState().S, 'Mine')
    expect(JSON.stringify(bundle)).not.toMatch(/trainingStyle|volumeRanges/)

    const foreign = { ...bundle, trainingStyle: 'low', volumeRanges: { chest: [1, 2] } }
    const res = useStore.getState().actProfile({ type: 'importPlan', bundle: parsePlan(JSON.stringify(foreign), builtIns), schedule: false })
    expect(res.ok).toBe(true)
    expect(useStore.getState().S.trainingStyle).toBe('high')
    expect(ranges().chest).toEqual({ range: [6, 12], edited: true })
  })

  it('invalid stored ranges and styles are ignored on Restore and on load', async () => {
    const { restoreFromBackup } = await import('./restore.js')
    const junk = { trainingStyle: 'extreme', volumeRanges: { chest: [12, 8], lats: [3, 99], biceps: [2.5, 9], trapezius: [1, 4], calves: [5, 9] } }
    restoreFromBackup({ ...cloneDef(), ...junk })
    const r = ranges()
    expect(r.chest).toEqual({ range: [10, 20], edited: false })
    expect(r.lats).toEqual({ range: [10, 20], edited: false })
    expect(r.biceps).toEqual({ range: [8, 18], edited: false })
    expect(r.trapezius).toEqual({ range: null, edited: false })
    expect(r.calves).toEqual({ range: [5, 9], edited: true })

    const S = normalizeState({ ...cloneDef(), ...junk }, Date.now())
    expect(S.trainingStyle).toBe('standard')
    expect(S.volumeRanges).toEqual({ calves: [5, 9] })
    expect(normalizeState({ ...cloneDef(), volumeRanges: 'nope' }, Date.now()).volumeRanges).toEqual({})
  })
})
