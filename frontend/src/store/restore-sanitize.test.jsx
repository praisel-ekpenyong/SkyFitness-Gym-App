// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore, createStore, appStorage } from './useStore.js'
import { fakeStorage, LOCAL_KEY } from '../test/fake-storage.js'
import { DEF, freshProfile, normalizeState, prepareBackup, toStoredProfile } from '../lib/profile/index.js'
import { catalogueOfProfile } from '../lib/catalogue.js'
import { useUI } from './useUI.js'
import { todayISO } from '../lib/dates.js'

vi.mock('../platform/sound.js', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))
vi.mock('../platform/mobile.js', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))

const cloneDef = () => JSON.parse(JSON.stringify(DEF))

function goodWorkout(id) {
  return {
    id, date: todayISO(), start: 1, end: 2, name: 'Push',
    entries: [{ id: 'ex-push', sets: [{ weight: 50, r: 8, done: true }] }],
  }
}

function goodRoutine(id) {
  return { id, name: 'Push ' + id, ex: [{ id: 'ex-push' }] }
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.getState().replaceState(cloneDef())
  useStore.setState({ storageBlocked: false })
  useUI.setState({ toastMsg: '' })
  appStorage.flush()
})

afterEach(() => {
  vi.restoreAllMocks()
  appStorage.flush()
})

describe('Restore skips bad Entries', () => {
  it('one malformed Entry never sinks a Restore; good Workouts and Routines land with a skipped count', async () => {
    const { restoreFromBackup } = await import('./restore.js')
    const backup = {
      ...cloneDef(),
      workouts: [
        goodWorkout('w-good'),
        {
          id: 'w-mixed', date: todayISO(), start: 1, end: 2, name: 'Pull',
          entries: [
            { id: 'ex-pull', sets: [{ weight: 60, r: 8, done: true }] },
            null,
            { id: 'ex-bad' },
          ],
        },
      ],
      routines: [
        goodRoutine('r-good'),
        { id: 'r-mixed', name: 'Pull', ex: [{ id: 'ex-pull' }, null, {}] },
      ],
    }
    let skipped = null
    expect(() => { skipped = restoreFromBackup(backup) }).not.toThrow()
    expect(skipped).toBeGreaterThan(0)
    const S = useStore.getState().S
    expect(S.workouts.map(w => w.id)).toEqual(expect.arrayContaining(['w-good', 'w-mixed']))
    expect(S.routines.map(r => r.id)).toEqual(expect.arrayContaining(['r-good', 'r-mixed']))
    const mixedW = S.workouts.find(w => w.id === 'w-mixed')
    expect(mixedW.entries).toHaveLength(1)
    expect(mixedW.entries[0].id).toBe('ex-pull')
    const mixedR = S.routines.find(r => r.id === 'r-mixed')
    expect(mixedR.ex).toHaveLength(1)
    const persisted = JSON.parse(localStorage.getItem(LOCAL_KEY))
    expect(persisted.workouts.map(w => w.id)).toEqual(expect.arrayContaining(['w-good', 'w-mixed']))
    expect(useUI.getState().toastMsg).toMatch(/skipped/i)
    expect(useUI.getState().toastMsg).toMatch(String(skipped))
    const { default: Home } = await import('../views/Home.jsx')
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    await act(async () => { root.render(React.createElement(Home)) })
    expect(container.textContent).toBeTruthy()
    await act(async () => { root.unmount() })
    container.remove()
  })

  it('a clean backup reports no skipped rows', async () => {
    const { restoreFromBackup } = await import('./restore.js')
    expect(restoreFromBackup(cloneDef())).toBe(0)
    expect(useUI.getState().toastMsg).toBe('Backup imported')
  })

  it('a backup with exactly one dropped row names that one row', async () => {
    const { restoreFromBackup } = await import('./restore.js')
    const backup = {
      ...cloneDef(),
      workouts: [goodWorkout('w-good'), { id: 'w-bad', date: todayISO() }],
      routines: [goodRoutine('r-good')],
    }
    expect(restoreFromBackup(backup)).toBe(1)
    expect(useUI.getState().toastMsg).toBe('Backup imported (1 skipped)')
  })

  it('a wholly malformed Workout element is skipped while good Workouts still land', async () => {
    const { restoreFromBackup } = await import('./restore.js')
    const backup = {
      ...cloneDef(),
      workouts: [goodWorkout('w-good'), { id: 'w-bad', date: todayISO() }],
      routines: [goodRoutine('r-good')],
    }
    let skipped = null
    expect(() => { skipped = restoreFromBackup(backup) }).not.toThrow()
    expect(skipped).toBeGreaterThan(0)
    const S = useStore.getState().S
    expect(S.workouts.map(w => w.id)).toContain('w-good')
    expect(S.workouts.map(w => w.id)).not.toContain('w-bad')
    expect(useUI.getState().toastMsg).toMatch(/skipped/i)
  })
})

describe('Restore of an old backup carrying exWeights and stamped prs', () => {
  it('loads, shows the same Best and Records as a backup without them, drops exWeights and keeps prs unchanged in storage', async () => {
    const { restoreFromBackup } = await import('./restore.js')
    const { best, loadRecords } = await import('../lib/training-log.js')
    const wk = (id, d, w, extra = {}) => ({ id, date: d, start: 1, end: 2, name: 'Push', entries: [{ id: '0025', sets: [{ weight: w, r: 5, done: true }] }], ...extra })
    const legacyCache = { '0025': { weight: 999, date: '2026-01-01', unit: 'kg' }, gone: { weight: 5 } }
    const clean = { ...cloneDef(), unit: 'kg', workouts: [wk('w1', '2026-01-01', 100), wk('w2', '2026-01-08', 110)] }
    const old = { ...clean, exWeights: legacyCache, workouts: [wk('w1', '2026-01-01', 100, { prs: ['0025'] }), wk('w2', '2026-01-08', 110, { prs: ['zzz'] })] }

    restoreFromBackup(clean)
    const S0 = useStore.getState().S
    const expected = { best: best(S0, '0025'), records: loadRecords(S0, S0.workouts[1]) }

    restoreFromBackup(JSON.parse(JSON.stringify(old)))
    const S = useStore.getState().S
    expect(best(S, '0025')).toBe(expected.best)
    expect(best(S, '0025')).toBe(110)
    expect(loadRecords(S, S.workouts[1])).toEqual(expected.records)
    expect(S).not.toHaveProperty('exWeights')
    expect(S.workouts.map(w => w.prs)).toEqual([['0025'], ['zzz']])
    appStorage.flush()
    const persisted = JSON.parse(localStorage.getItem(LOCAL_KEY))
    expect(persisted).not.toHaveProperty('exWeights')
    expect(persisted.workouts.map(w => w.prs)).toEqual([['0025'], ['zzz']])
  })
})

describe('stale Day override falls back without badge', () => {
  let root
  let container

  afterEach(async () => {
    if (root) await act(async () => { root.unmount() })
    if (container) container.remove()
    root = null
    container = null
  })

  it('a Day override pointing at a deleted Routine shows the week schedule with no Rescheduled badge', async () => {
    const today = todayISO()
    const wd = new Date(today + 'T12:00:00').getDay()
    useStore.getState().update(s => {
      s.routines = [{ id: 'r-week', name: 'Push', icon: 'pushup', ex: [{ id: 'ex-push' }] }]
      s.week = { [wd]: 'r-week' }
      s.dayPlan = { [today]: 'r-deleted' }
      s.workouts = []
      s.active = null
      s.bodyweight = []
    })
    const { default: Home } = await import('../views/Home.jsx')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => { root.render(React.createElement(Home)) })
    expect(container.textContent).toContain('Push')
    expect(container.querySelector('.home-badge').textContent).toBe('Scheduled today')
    expect(container.textContent).not.toMatch(/\bRescheduled/i)
  })
})


describe('Reset replaces the Profile through the Restore path', () => {
  it('clears planted data, never aliases DEF into the atom, and keeps DEF pristine', async () => {
    const { resetProfile } = await import('./restore.js')
    useStore.getState().update(s => {
      s.workouts = [{ id: 'w-x', date: todayISO() }]
      s.favorites = ['ex-push']
    })
    resetProfile()

    const S = useStore.getState().S
    expect(S.workouts).toEqual([])
    expect(S.favorites).toEqual([])
    expect(S).not.toBe(DEF)
    const defBefore = JSON.stringify(DEF)
    useStore.getState().update(s => { s.unit = 'lb' })
    expect(JSON.stringify(DEF)).toBe(defBefore)
  })
})

describe('Restore keeps every DEF key and puts the Training log in order', () => {
  it('copies every DEF key except the Active workout, plus the legacy streakRule', async () => {
    const { restoreFromBackup } = await import('./restore.js')
    const backup = {
      schemaVersion: DEF.schemaVersion,
      unit: 'lb', restSec: 45, sound: false, keepAwake: false, theme: 'light', accent: 'sky',
      body: 'female', targetW: 78,
      bodyweight: [{ date: '2026-01-01', weight: 78, t: 1 }],
      routines: [goodRoutine('r-keep')],
      week: { 1: 'r-keep' },
      dayPlan: { '2026-01-05': 'r-keep' },
      workouts: [goodWorkout('w-keep')],
      active: { id: 'never-restored', entries: [{ id: 'ex-push', sets: [] }] },
      customEx: [{ id: 'cx-keep', name: 'Cable Thing', bodyPart: 'chest', custom: true }],
      gifSize: 'small', favorites: ['ex-push'],
      reminder: { on: true, time: '07:00', tz: 'Europe/Berlin' },
      effort: 'rpe', lastExport: 1234, displayName: 'Sky',
      sex: 'female', birthYear: 1990,
      trainingStyle: 'high', volumeRanges: { chest: [5, 12] }, streakRule: 'strict',
    }

    restoreFromBackup(backup)

    const S = useStore.getState().S
    expect(S.active).toBeNull()
    for (const key of Object.keys(DEF).filter(k => k !== 'active' && k !== 'routines')) {
      expect(S[key], `DEF key ${key}`).toEqual(backup[key])
    }
    expect(S.routines.map(r => ({ ...r, ex: r.ex.map(({ rowId, ...e }) => e) })), 'DEF key routines').toEqual(backup.routines)
    expect(S.routines.every(r => r.ex.every(e => typeof e.rowId === 'string' && e.rowId))).toBe(true)
    expect(S.streakRule).toBe('strict')
  })

  it('cleans a restored sex and birth year once, through normalizeState, with the same result as before', async () => {
    const { restoreFromBackup } = await import('./restore.js')
    const year = new Date().getFullYear()

    restoreFromBackup({ ...cloneDef(), sex: 'male', birthYear: 1966 })
    expect(useStore.getState().S).toMatchObject({ sex: 'male', birthYear: 1966 })

    restoreFromBackup({ ...cloneDef(), sex: 'robot', birthYear: year + 1 })
    expect(useStore.getState().S).toMatchObject({ sex: null, birthYear: null })

    restoreFromBackup({ ...cloneDef(), sex: 42, birthYear: '1990' })
    expect(useStore.getState().S).toMatchObject({ sex: null, birthYear: null })

    expect(prepareBackup({ workouts: [], routines: [], sex: 'robot' }, Date.now()).profile.sex).toBeNull()
  })

  it('sorts an unsorted backup by date, then start, then original position', async () => {
    const { restoreFromBackup } = await import('./restore.js')
    const wk = (id, d, start) => ({ id, date: d, start, end: start + 1, name: 'Push', entries: [] })
    restoreFromBackup({
      ...cloneDef(),
      workouts: [
        wk('late', '2026-02-01', 1),
        wk('early-second', '2026-01-01', 50),
        wk('early-first', '2026-01-01', 10),
        wk('first-tie', '2026-01-01', 10),
      ],
    })
    const S = useStore.getState().S
    expect(S.workouts.map(w => w.id)).toEqual(['early-first', 'first-tie', 'early-second', 'late'])
  })

  it('upgrades a legacy warm-up shape on restore, the same way boot does', async () => {
    const { restoreFromBackup } = await import('./restore.js')
    const { schemaVersion, ...version0 } = cloneDef()
    const backup = {
      ...version0,
      workouts: [{
        id: 'w-legacy', date: todayISO(), start: 1, end: 2, name: 'Push',
        entries: [{ id: 'ex-push', sets: [{ warmup: true, weight: 40, r: 5, done: true }, { weight: 60, r: 5, done: true }] }],
      }],
    }
    restoreFromBackup(backup)
    expect(useStore.getState().S.workouts[0].entries[0].sets[0]).toEqual({ weight: 40, r: 5, done: true, phase: 'warmup' })
  })

  it('restores a pre-effort backup with showRir: true as effort rir, the same way boot does', async () => {
    const { restoreFromBackup } = await import('./restore.js')
    const { schemaVersion, effort, ...version0 } = cloneDef()
    restoreFromBackup({ ...version0, showRir: true })
    const S = useStore.getState().S
    expect(S.effort).toBe('rir')
    expect(S).not.toHaveProperty('showRir')
  })
})

describe('Normal load of a Profile carrying exWeights and stamped prs', () => {
  it('drops exWeights and keeps prs unchanged through normalizeState', () => {
    const legacyCache = { '0025': { weight: 999, date: '2026-01-01', unit: 'kg' } }
    const w = { id: 'w1', date: '2026-01-01', start: 1, end: 2, name: 'Push', prs: ['0025'], entries: [{ id: '0025', sets: [{ weight: 100, r: 5, done: true }] }] }
    const S = normalizeState({ ...cloneDef(), schemaVersion: 1, exWeights: legacyCache, workouts: [w] }, Date.now())
    expect(S).not.toHaveProperty('exWeights')
    expect(S.workouts[0].prs).toEqual(['0025'])
  })
})

describe('one row predicate per collection at the admission edge', () => {
  const NOW = new Date(2026, 0, 5, 12).getTime()
  const admit = extra => normalizeState({ ...cloneDef(), ...extra }, NOW)
  const routine = id => ({ id, name: 'Routine ' + id, icon: 'barbell', ex: [] })

  it('keeps a Weigh-in only when it has a date string and a finite, positive weight', () => {
    const S = admit({
      bodyweight: [null, { date: '2026-01-01' }, { date: '2026-01-01', weight: 0 }, { date: '2026-01-02', weight: 80 }],
    })
    expect(S.bodyweight).toEqual([{ date: '2026-01-02', weight: 80 }])
  })

  it('keeps a custom exercise only when it has a non-empty id and name', () => {
    const S = admit({
      customEx: [null, { id: '', name: 'x' }, { id: 'c1', name: '' }, { id: 'c2', name: 'Mine' }],
    })
    expect(S.customEx).toEqual([{ id: 'c2', name: 'Mine' }])
  })

  it('keeps a Week schedule entry only when it names a Routine that survived', () => {
    const S = admit({ routines: [routine('r1'), null], week: { 1: 'r1', 2: 'gone', 3: null } })
    expect(S.week).toEqual({ 1: 'r1' })
  })

  it('keeps a Day override only for rest or a Routine that survived', () => {
    const S = admit({ routines: [routine('r1')], dayPlan: { a: 'r1', b: 'gone', c: 'rest', d: '', e: 7 } })
    expect(S.dayPlan).toEqual({ a: 'r1', c: 'rest' })
  })

  it('keeps only string Favorites', () => {
    expect(admit({ favorites: ['ex-push', 5, null] }).favorites).toEqual(['ex-push'])
  })

  it('keeps a Workout, Entry and Routine only when the existing predicates hold', () => {
    const S = admit({
      workouts: [
        { id: 'w-good', date: '2026-01-01', start: 1, end: 2, name: 'Push', entries: [{ id: 'ex-push', sets: [] }] },
        { id: 'w-bad' },
        { id: 'w-mixed', date: '2026-01-02', start: 1, end: 2, name: 'Pull', entries: [{ id: 'ex-pull', sets: [] }, null, { id: 'no-sets' }] },
      ],
      routines: [
        { id: 'r-good', name: 'Push', icon: 'barbell', ex: [{ id: 'ex-push' }] },
        { id: 'r-bad' },
        { id: 'r-mixed', name: 'Pull', icon: 'barbell', ex: [{ id: 'ex-pull' }, null, {}] },
      ],
    })
    expect(S.workouts.map(w => w.id).sort()).toEqual(['w-good', 'w-mixed'])
    expect(S.workouts.find(w => w.id === 'w-mixed').entries.map(e => e.id)).toEqual(['ex-pull'])
    expect(S.routines.map(r => r.id)).toEqual(['r-good', 'r-mixed'])
    expect(S.routines.find(r => r.id === 'r-mixed').ex.map(e => e.id)).toEqual(['ex-pull'])
  })
})

describe('boot and another tab apply the same row predicates', () => {
  it('a store created over a malformed localStorage copy drops the rows at once', () => {
    const stored = toStoredProfile({ ...freshProfile(), customEx: [null], bodyweight: [null], favorites: ['ex-push', 5] })
    localStorage.setItem(LOCAL_KEY, JSON.stringify(stored))

    const store = createStore(fakeStorage().storage)

    const S = store.getState().S
    expect(S.customEx).toEqual([])
    expect(S.bodyweight).toEqual([])
    expect(S.favorites).toEqual(['ex-push'])
  })

  it('boot admits a read Profile without the malformed rows it carried', async () => {
    const { storage } = fakeStorage({
      read: async () => ({
        ...freshProfile(), _ts: Date.now() + 60_000, customEx: [null], bodyweight: [null], favorites: ['ex-push', 5],
      }),
    })
    const store = createStore(storage)
    store.setState({ S: { ...freshProfile(), _ts: 1 } })
    await store.getState().boot()
    storage.flush()

    const S = store.getState().S
    expect(S.customEx).toEqual([])
    expect(S.bodyweight).toEqual([])
    expect(S.favorites).toEqual(['ex-push'])
    expect(catalogueOfProfile(S).all().every(ex => typeof ex.id === 'string')).toBe(true)
  })

  it('another tab admits a stored Profile without the malformed rows it carried', () => {
    useStore.setState({ S: { ...freshProfile(), _ts: 1 } })
    const theirs = toStoredProfile({
      ...freshProfile(), _ts: 2, customEx: [null], bodyweight: [null], favorites: ['ex-push', 5],
    })
    window.dispatchEvent(new StorageEvent('storage', { key: LOCAL_KEY, newValue: JSON.stringify(theirs) }))

    const S = useStore.getState().S
    expect(S.customEx).toEqual([])
    expect(S.bodyweight).toEqual([])
    expect(S.favorites).toEqual(['ex-push'])
  })
})
