// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { chipIn, chipNamesIn, lineNamed, linesIn, search } from './test/library-queries.js'
import { allChips, chipRow, chipNamed, isOn, typeInto } from './test/catalogue-queries.js'
import Library from './views/Library.tsx'
import { ExerciseDetail } from './sheets/exercise-detail.tsx'
import { ExercisePicker } from './sheets/exercise-picker.tsx'
import { CustomExForm } from './sheets/custom-exercise.tsx'
import { useStore } from './store/useStore.ts'
import { seedProfile } from './test/seed-profile.js'
import { DEF } from './lib/profile/index.ts'
import { primaryMuscleOf, secondaryMusclesOf, matchesMuscleFilter } from './lib/muscles.ts'
import { loadOfWorkouts, levelsOf, rankOf } from './lib/muscle-load.ts'
import { buildPlanBundle, parsePlan, mergePlan } from './lib/plan-share.ts'
import { act as actOn } from './lib/active-workout.ts'
import { catalogueOf } from './lib/catalogue.ts'
import { SCHEMA_VERSION } from './lib/profile/index.ts'

const builtIns = catalogueOf([])
const liveEx = id => catalogueOf(useStore.getState().S.customEx).get(id)

const logged = active => actOn({ schemaVersion: SCHEMA_VERSION, unit: 'kg', routines: [], workouts: [], active }, { type: 'finish' }).result.workout

vi.mock('./platform/sound.ts', async orig => (await import('./test/platform-mocks.js')).mockSound(await orig()))
vi.mock('./platform/mobile.ts', async orig => (await import('./test/platform-mocks.js')).mockMobile(await orig()))

let container
let root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  if (container) container.remove()
  root = null
  container = null
  vi.restoreAllMocks()
})

const getChip = (scope, label) => chipNamed(allChips(scope), label)

const FILTER_CHIP_LABELS = [
  'Traps', 'Shoulders', 'Front delts', 'Side delts', 'Rear delts', 'Chest', 'Upper back',
  'Lats', 'Serratus', 'Biceps', 'Triceps', 'Forearms', 'Abs', 'Obliques', 'Lower back',
  'Glutes', 'Quads', 'Hamstrings', 'Adductors', 'Hip flexors', 'Calves', 'Shins', 'Cardio',
]

const RANKED_WORKED = ['upper-back', 'lats', 'chest']
const RANKED_MISSED = [
  'trapezius', 'front-delts', 'side-delts', 'rear-delts', 'serratus', 'biceps', 'triceps',
  'forearm', 'abs', 'obliques', 'lower-back', 'gluteal', 'quadriceps', 'hamstring',
  'adductors', 'hip-flexors', 'calves', 'tibialis',
]

function expectIsolatedLatsLevels() {
  const pureLat = levelsOf({ lats: 10, 'upper-back': 0 })
  const pureUpper = levelsOf({ lats: 0, 'upper-back': 10 })
  expect(pureLat.lats).toBe(4)
  expect(pureLat['upper-back']).toBe(0)
  expect(pureUpper['upper-back']).toBe(4)
  expect(pureUpper.lats).toBe(0)
}

function pickAndShowAll(chip) {
  fireEvent.click(chip)
  const more = () => within(container).queryByRole('button', { name: 'Show more' })
  while (more()) fireEvent.click(more())
}

describe('Ticket 03 — Library and Picker filters plus Exercise Detail presentation', () => {
  it('Library renders filter chips with literal labels in a fixed order, after All muscles', async () => {
    await act(async () => { root.render(<MemoryRouter><Library /></MemoryRouter>) })
    search(container, 'a')
    const chips = chipNamesIn(container)
    expect(chips[0]).toBe('All muscles')
    expect(chips.filter(c => FILTER_CHIP_LABELS.includes(c))).toEqual(FILTER_CHIP_LABELS)
  })

  it('clicking Lats shows primary lat exercises and secondary contributors; clicking Upper back shows disjoint primary set', async () => {
    await act(async () => { root.render(<MemoryRouter initialEntries={['/library?group=Back']}><Library /></MemoryRouter>) })
    pickAndShowAll(chipIn(container, 'Lats'))
    expect(lineNamed(container, 'alternate lateral pulldown')).toBeTruthy()
    expect(lineNamed(container, 'barbell bent over row')).toBeTruthy()

    pickAndShowAll(chipIn(container, 'Upper back'))
    expect(lineNamed(container, 'barbell bent over row')).toBeTruthy()
    const latUnderUpper = lineNamed(container, 'alternate lateral pulldown')
    expect(within(latUnderUpper).getByText(/also upper back/)).toBeTruthy()

    pickAndShowAll(chipIn(container, 'Lats'))
    expect(within(lineNamed(container, 'alternate lateral pulldown')).queryByText(/also/)).toBeNull()
  })

  it('crossover compounds display "also lats" or "also upper back" beside the main muscle', async () => {
    await act(async () => { root.render(<MemoryRouter initialEntries={['/library?group=Back']}><Library /></MemoryRouter>) })
    pickAndShowAll(chipIn(container, 'Upper back'))
    expect(within(lineNamed(container, 'alternate lateral pulldown')).getByText(/also upper back/)).toBeTruthy()

    const custom = { id: 'c-test-latsec', name: 'Custom Row to Lats', bodyPart: 'back', tg: 'upper-back', sm: ['lats'], eq: 'custom', custom: true }
    await act(async () => { seedProfile(s => { s.customEx.push(custom) }) })
    pickAndShowAll(chipIn(container, 'Lats'))
    expect(within(lineNamed(container, 'Custom Row to Lats')).getByText(/also lats/)).toBeTruthy()
  })

  it('ExercisePicker renders the same literal chip labels in the same order and matches the same semantics', async () => {
    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })
    const chips = chipRow(container, 0).map(c => c.textContent.trim())
    expect(chips.filter(c => FILTER_CHIP_LABELS.includes(c))).toEqual(FILTER_CHIP_LABELS)
    const latsChip = getChip(container, 'Lats')
    pickAndShowAll(latsChip)
    let items = linesIn(container)
    expect(items.some(it => it.textContent.toLowerCase().includes('alternate lateral pulldown'))).toBe(true)
    expect(items.some(it => it.textContent.toLowerCase().includes('barbell bent over row'))).toBe(true)

    const upperChip = getChip(container, 'Upper back')
    pickAndShowAll(upperChip)
    items = linesIn(container)
    expect(items.some(it => it.textContent.toLowerCase().includes('barbell bent over row'))).toBe(true)
  })

  it('text search for lats/latissimus matches canonical lats group and rhomboids matches upper-back via alias-aware search', async () => {
    await act(async () => { root.render(<MemoryRouter initialEntries={['/library?group=Back']}><Library /></MemoryRouter>) })
    const found = name => {
      while (!lineNamed(container, name)) fireEvent.click(within(container).getByRole('button', { name: 'Show more' }))
      return true
    }
    search(container, 'lats')
    expect(found('alternate lateral pulldown')).toBe(true)
    search(container, 'rhomboids')
    expect(found('barbell bent over row')).toBe(true)
    search(container, 'latissimus')
    expect(found('alternate lateral pulldown')).toBe(true)
  })

  it('ExerciseDetail names Lats first for a vertical pull and Upper back first for a row', async () => {
    const latEx = builtIns.get('0007')
    await act(async () => { root.render(<ExerciseDetail ex={latEx} close={vi.fn()} />) })
    expect(within(container).getByText(/^Lats, /)).toBeTruthy()
    expect(within(container).getByText(/^Works lats, .*biceps/)).toBeTruthy()
    expect(within(container).getByText(/^Works lats, .*upper back/)).toBeTruthy()

    await act(async () => { root.unmount() })
    container.innerHTML = ''
    root = createRoot(container)
    const rowEx = builtIns.get('0027')
    await act(async () => { root.render(<ExerciseDetail ex={rowEx} close={vi.fn()} />) })
    expect(within(container).getByText(/^Upper back, /)).toBeTruthy()
    expect(within(container).getByText(/^Works upper back, .*biceps/)).toBeTruthy()
    expect(within(container).getByText(/^Works upper back, .*rear delts/)).toBeTruthy()
  })
})

describe('Ticket 04 — Custom exercise lifecycle with lats', () => {
  it('form offers Lats as primary alongside Upper back, secondary includes other posterior muscle', async () => {
    await act(async () => { root.render(<CustomExForm onDone={vi.fn()} close={vi.fn()} />) })
    const primaryChips = chipRow(container, 0).map(c => c.textContent.trim())
    expect(primaryChips).toContain('Lats')
    expect(primaryChips).toContain('Upper back')
    const latsPrimary = chipRow(container, 0).find(c => c.textContent.trim() === 'Lats')
    fireEvent.click(latsPrimary)
    const secChips = chipRow(container, 1).map(c => c.textContent.trim())
    expect(secChips).toContain('Upper back')
    expect(secChips).not.toContain('Lats')
  })

  it('saving custom exercise with primary Lats persists tg:lats and derives bp:back; secondary Lats persists correctly', async () => {
    const onDone = vi.fn()
    const close = vi.fn()
    await act(async () => { root.render(<CustomExForm onDone={onDone} close={close} />) })
    const nameInput = within(container).getByRole('textbox', { name: 'Exercise name' })
    typeInto(nameInput, 'My Lat Pull Machine')
    const latsPrimary = chipRow(container, 0).find(c => c.textContent.trim() === 'Lats')
    fireEvent.click(latsPrimary)
    const upperSec = chipRow(container, 1).find(c => c.textContent.trim() === 'Upper back')
    fireEvent.click(upperSec)
    const saveBtn = within(container).getByRole('button', { name: /Create exercise/ })
    fireEvent.click(saveBtn)
    const created = useStore.getState().S.customEx.find(c => c.name === 'My Lat Pull Machine')
    expect(created).toBeTruthy()
    expect(created.tg).toBe('lats')
    expect(created.sm).toEqual(['upper-back'])
    expect(created.bodyPart).toBe('back')
    await act(async () => { root.unmount() })
    container.innerHTML = ''
    root = createRoot(container)
    await act(async () => { root.render(<CustomExForm existing={created} onDone={vi.fn()} close={vi.fn()} />) })
    const latsOn = chipRow(container, 0).find(c => c.textContent.trim() === 'Lats')
    expect(isOn(latsOn)).toBe(true)
    const upperSecOn = chipRow(container, 1).find(c => c.textContent.trim() === 'Upper back')
    expect(isOn(upperSecOn)).toBe(true)
  })

  it('saving Upper back primary with secondary Lats persists correctly', async () => {
    const onDone = vi.fn()
    await act(async () => { root.render(<CustomExForm onDone={onDone} close={vi.fn()} />) })
    const nameInput = within(container).getByRole('textbox', { name: 'Exercise name' })
    typeInto(nameInput, 'My Row Machine')
    const upperPrimary = chipRow(container, 0).find(c => c.textContent.trim() === 'Upper back')
    fireEvent.click(upperPrimary)
    const latsSec = chipRow(container, 1).find(c => c.textContent.trim() === 'Lats')
    fireEvent.click(latsSec)
    const saveBtn = within(container).getByRole('button', { name: /Create exercise/ })
    fireEvent.click(saveBtn)
    const created = useStore.getState().S.customEx.find(c => c.name === 'My Row Machine')
    expect(created.tg).toBe('upper-back')
    expect(created.sm).toEqual(['lats'])
    expect(created.bodyPart).toBe('back')
  })

  it('legacy custom with only bp:back resolves via 3-way fallback and appears under both filters', async () => {
    const legacy = { id: 'c-legacy-back', name: 'Old Back Lift', bodyPart: 'back', eq: 'custom', custom: true }
    seedProfile(s => { s.customEx = [legacy] })
    expect(primaryMuscleOf(liveEx('c-legacy-back'))).toBe('lats')
    expect(secondaryMusclesOf(liveEx('c-legacy-back'))).toEqual(['upper-back', 'lower-back'])
    expect(matchesMuscleFilter(liveEx('c-legacy-back'), 'lats')).toBe(true)
    expect(matchesMuscleFilter(liveEx('c-legacy-back'), 'upper-back')).toBe(true)
    expect(matchesMuscleFilter(liveEx('c-legacy-back'), 'lower-back')).toBe(true)
    await act(async () => { root.render(<MemoryRouter initialEntries={['/library?group=Back']}><Library /></MemoryRouter>) })
    fireEvent.click(chipIn(container, 'Lats'))
    expect(lineNamed(container, 'Old Back Lift')).toBeTruthy()
    fireEvent.click(chipIn(container, 'Upper back'))
    expect(within(lineNamed(container, 'Old Back Lift')).getByText(/also upper back/)).toBeTruthy()
  })

  it('full profile export preserves tg/sm with lats; plan import accepts lats slug and derives bp', async () => {
    const custom = { id: 'c-lats-1', name: 'Lat Machine Custom', bodyPart: 'back', tg: 'lats', sm: ['upper-back'], eq: 'custom', custom: true }
    const routine = { id: 'r1', name: 'Back Day', icon: '💪', ex: [{ id: 'c-lats-1', sets: 3, reps: 10 }] }
    seedProfile(s => { s.customEx = [custom]; s.routines = [routine] })
    const exported = JSON.parse(JSON.stringify(useStore.getState().S))
    expect(exported.customEx.find(c => c.id === 'c-lats-1').tg).toBe('lats')
    expect(exported.customEx.find(c => c.id === 'c-lats-1').sm).toEqual(['upper-back'])
    const bundle = buildPlanBundle(useStore.getState().S, 'Test Plan')
    expect(bundle.customEx.find(c => c.id === 'c-lats-1').tg).toBe('lats')
    expect(bundle.customEx.find(c => c.id === 'c-lats-1').sm).toEqual(['upper-back'])
    const json = JSON.stringify(bundle)
    const parsed = parsePlan(json, builtIns)
    expect(parsed.customEx[0].tg).toBe('lats')
    const target = { schemaVersion: SCHEMA_VERSION, routines: [], customEx: [], week: {} }
    mergePlan(target, parsed)
    expect(target.customEx[0].tg).toBe('lats')
    expect(target.customEx[0].sm).toEqual(['upper-back'])
    const newId = target.customEx[0].id
    expect(newId).not.toBe('c-lats-1')
    seedProfile(s => { s.customEx = target.customEx })
    expect(primaryMuscleOf(liveEx(newId))).toBe('lats')
    expect(matchesMuscleFilter(liveEx(newId), 'lats')).toBe(true)
    expect(matchesMuscleFilter(liveEx(newId), 'upper-back')).toBe(true)
  })
})

describe('Ticket 05 — Stats Muscle Balance integration', () => {
  it('derives separate effective-sets buckets for lats and upper-back via loadOf and shades via levelsOf', async () => {
    const latW = logged({
      id: 'w-lat', date: '2026-08-20', start: Date.now() - 86400000, routineId: null, name: 'Lat Day', bw: 80,
      entries: [{ id: '0007', sets: [{ done: true, weight: 50, r: 10 }, { done: true, weight: 50, r: 10 }] }]
    })
    const rowW = logged({
      id: 'w-row', date: '2026-08-21', start: Date.now() - 3600000, routineId: null, name: 'Row Day', bw: 80,
      entries: [{ id: '0027', sets: [{ done: true, weight: 60, r: 10 }, { done: true, weight: 60, r: 10 }] }]
    })
    const latLoad = loadOfWorkouts([latW], builtIns, null)
    expect(latLoad.lats).toBeCloseTo(2, 5)
    expect(latLoad['upper-back']).toBeCloseTo(0.8, 5)
    const rowLoad = loadOfWorkouts([rowW], builtIns, null)
    expect(rowLoad['upper-back']).toBeCloseTo(2, 5)
    expect(rowLoad.lats).toBeCloseTo(0.8, 5)
    const latLevels = levelsOf(latLoad)
    expect(latLevels.lats).toBe(4)
    expect(latLevels['upper-back']).toBe(2)
    expectIsolatedLatsLevels()
  })

  it('rankOf orders worked muscles by load and missed muscles from the literal fixture', () => {
    const { worked, missed } = rankOf({ lats: 5, 'upper-back': 10, chest: 1 })
    expect(worked).toEqual(RANKED_WORKED)
    expect(missed).toEqual(RANKED_MISSED)
  })

  it('historic workouts reinterpret live under new split (no migration) - long-term balance reflects precise model', () => {
    const histW = {
      id: 'w-hist', date: '2026-01-01', start: Date.UTC(2026, 0, 1, 10), unit: 'kg',
      entries: [{ id: 'c-legacy-hist', sets: [{ done: true, weight: 50, r: 10 }, { done: true, weight: 50, r: 10 }] }],
    }
    seedProfile(s => { s.customEx = [{ id: 'c-legacy-hist', name: 'Old Back Lift Hist', bodyPart: 'back', eq: 'custom', custom: true }] })
    const load = loadOfWorkouts([histW], catalogueOf(useStore.getState().S.customEx), null)
    expect(load.lats).toBeCloseTo(2, 5)
    expect(load['upper-back']).toBeCloseTo(0.8, 5)
    expect(load['lower-back']).toBeCloseTo(0.8, 5)
  })
})
