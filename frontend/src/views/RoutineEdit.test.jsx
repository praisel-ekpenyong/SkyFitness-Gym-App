// @vitest-environment happy-dom
import { act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import RoutineEdit from './RoutineEdit.tsx'
import { useStore } from '../store/useStore.ts'
import { seedProfile } from '../test/seed-profile.js'
import { DEF } from '../lib/profile/index.ts'
import { DEFAULT_GLYPH } from '../lib/glyphs.ts'
import { useUI } from '../store/useUI.ts'
import Modals from '../components/Modals.tsx'
import { setNav } from '../platform/nav.ts'
import { fireEvent, screen, within } from '@testing-library/react'
import { buttonNamed, leafTexts, openSheets, pick, pickExercise, sheetField, tapInSheet, topSheet, typeInSheet } from '../test/sheet-host.jsx'

const mocks = vi.hoisted(() => ({
  nav: vi.fn(),
  route: { state: null },
}))

vi.mock('react-router-dom', () => ({
  useNavigate: () => mocks.nav,
  useParams: () => ({ id: 'r-test-1' }),
  useLocation: () => mocks.route,
}))


let container
let root

const routine = () => useStore.getState().S.routines.find(x => x.id === 'r-test-1')

const renderEditor = () => act(async () => { root.render(<><RoutineEdit /><Modals /></>) })

const startMoving = () => {
  fireEvent.click(screen.getByRole('button', { name: 'More' }))
  tapInSheet('Reorder and superset')
}

const linkKeys = () => screen.getAllByRole('button', { name: 'Superset with exercise above' })

const openRow = name => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  const st = JSON.parse(JSON.stringify(DEF))
  st.routines = [
    {
      id: 'r-test-1',
      name: 'Push Day',
      icon: '💪',
      ex: [
        { id: '0001', sets: 4, reps: 10, weight: 20, mode: 'reps', group: 'sg-0-1' },
        { id: '0002', sets: 4, reps: 12, weight: 15, mode: 'reps', group: 'sg-0-1' },
        { id: '0003', sets: 3, reps: 8, weight: 50, mode: 'reps' },
      ],
    },
  ]
  st.exWeights = {
    '0028': { weight: 65 },
  }
  st.workouts = [
    {
      id: 'w-prev',
      routineId: 'r-test-1',
      entries: [
        {
          id: '0028',
          target: { sets: 3, reps: 8, weight: 65, mode: 'reps' },
          sets: [{ weight: 65, r: 8, done: true }],
        },
      ],
    },
  ]
  useStore.getState().replaceState(st)
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  mocks.nav.mockReset()
  mocks.route = { state: null }
  setNav(mocks.nav)
})

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  if (container) container.remove()
  root = null
  container = null
  vi.restoreAllMocks()
})

describe('RoutineEdit exercise config', () => {
  it('tapping an exercise opens its config sheet with its Target, Save, Replace and Remove', async () => {
    await renderEditor()

    openRow('3/4 sit-up')

    expect(within(topSheet()).getByRole('heading', { name: '3/4 sit-up' })).toBeTruthy()
    expect(/** @type {HTMLInputElement} */ (sheetField('Sets')).value).toBe('4')
    expect(/** @type {HTMLInputElement} */ (sheetField('Reps')).value).toBe('10')
    for (const name of ['Save', 'Replace exercise', 'Remove from routine']) {
      expect(within(topSheet()).getByRole('button', { name })).toBeTruthy()
    }
  })

  it('saving an exercise replaces its settings, so a setting turned off is cleared', async () => {
    const seeded = JSON.parse(JSON.stringify(useStore.getState().S))
    Object.assign(seeded.routines[0].ex[0], { side: true, rest: 150, prog: 'double', repsMin: 8, notes: 'Slow eccentric' })
    useStore.getState().replaceState(seeded)
    await renderEditor()

    openRow('3/4 sit-up')
    fireEvent.click(within(topSheet()).getByRole('switch', { name: 'Reps per side' }))
    tapInSheet(/^Rest duration/)
    tapInSheet(/^Default/)
    tapInSheet(/^Rule/)
    tapInSheet(/^Follow the routine/)
    fireEvent.change(within(topSheet()).getByRole('textbox', { name: 'Notes and cues' }), { target: { value: '' } })
    tapInSheet('Decrease Sets')
    tapInSheet('Save')

    expect(openSheets()).toEqual([])
    expect(routine().ex[0]).toEqual({ id: '0001', group: 'sg-0-1', sets: 3, mode: 'reps', reps: 10, weight: 20, rowId: expect.any(String) })
  })

  it('Remove from routine asks first, then takes only that exercise out', async () => {
    await renderEditor()

    openRow('air bike')
    tapInSheet('Remove from routine')

    expect(within(topSheet()).getByRole('heading', { name: 'Remove air bike?' })).toBeTruthy()
    expect(routine().ex.map(e => e.id)).toEqual(['0001', '0002', '0003'])

    tapInSheet('Remove')

    expect(openSheets()).toEqual([])
    expect(routine().ex.map(e => e.id)).toEqual(['0001', '0002'])
    expect(screen.queryByText('air bike')).toBeNull()
  })
})

describe('RoutineEdit Add exercise', () => {
  it('keeps the picker open after Add to routine, so several exercises can be added in a row', async () => {
    await renderEditor()

    fireEvent.click(screen.getByRole('button', { name: 'Add exercise' }))
    pickExercise('barbell bench press')
    tapInSheet('Add to routine')

    expect(within(topSheet()).getByRole('heading', { name: 'Add exercise' })).toBeTruthy()
    pickExercise('barbell clean and press')
    tapInSheet('Add to routine')

    expect(routine().ex.map(e => e.id)).toEqual(['0001', '0002', '0003', '0025', '0028'])
  })
})

describe('RoutineEdit exercise replacement', () => {
  it('Replace exercise picks a new one in place, seeds its Target, and keeps the superset group', async () => {
    await renderEditor()

    openRow('3/4 sit-up')
    tapInSheet('Replace exercise')
    pickExercise('barbell clean and press')

    expect(within(topSheet()).getByRole('heading', { name: 'barbell clean and press' })).toBeTruthy()
    expect(/** @type {HTMLInputElement} */ (sheetField('Sets')).value).toBe('4')
    expect(/** @type {HTMLInputElement} */ (sheetField('Weight (kg)')).value).toBe('65')
    expect(within(topSheet()).queryByRole('button', { name: 'Replace exercise' })).toBeNull()
    typeInSheet('Reps', 8)
    tapInSheet('Add to routine')

    expect(routine().ex).toHaveLength(3)
    expect(routine().ex[0]).toEqual({ id: '0028', group: 'sg-0-1', sets: 4, reps: 8, weight: 65, mode: 'reps', rowId: expect.any(String) })
    expect(routine().ex[1]).toMatchObject({ id: '0002', group: 'sg-0-1' })
    expect(routine().ex[2].id).toBe('0003')
    expect(routine().ex[2]).not.toHaveProperty('sg')
    expect(openSheets()).toEqual([])
    expect(screen.getByText('barbell clean and press')).toBeTruthy()
    expect(screen.queryByText('3/4 sit-up')).toBeNull()
  })

  it('replaces a non-superset exercise without adding a superset group', async () => {
    await renderEditor()

    openRow('air bike')
    tapInSheet('Replace exercise')
    pickExercise('barbell clean-grip front squat')

    expect(/** @type {HTMLInputElement} */ (sheetField('Sets')).value).toBe('3')
    typeInSheet('Reps', 10)
    typeInSheet('Weight (kg)', 40)
    tapInSheet('Add to routine')

    expect(routine().ex).toHaveLength(3)
    expect(routine().ex[2]).toEqual({ id: '0029', sets: 3, reps: 10, weight: 40, mode: 'reps', rowId: expect.any(String) })
  })

  it('leaves the routine as it was when the picker is closed without a pick', async () => {
    const before = JSON.parse(JSON.stringify(routine().ex))
    await renderEditor()

    openRow('3/4 sit-up')
    tapInSheet('Replace exercise')
    expect(within(topSheet()).getByRole('heading', { name: 'Add exercise' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })

    expect(openSheets()).toEqual([])
    expect(routine().ex).toEqual(before)
  })

  it('cancelling the replacement\'s config sheet goes back to the picker and leaves the routine as it was', async () => {
    const before = JSON.parse(JSON.stringify(routine().ex))
    await renderEditor()

    openRow('3/4 sit-up')
    tapInSheet('Replace exercise')
    pickExercise('barbell clean and press')
    fireEvent.keyDown(window, { key: 'Escape' })

    expect(within(topSheet()).getByRole('heading', { name: 'Add exercise' })).toBeTruthy()
    expect(routine().ex).toEqual(before)
  })

  it('clears notes on replacement so outgoing notes do not pollute the new exercise', async () => {
    seedProfile(s => {
      s.routines.find(x => x.id === 'r-test-1').ex[0].notes = 'Outgoing machine setup cue'
    })
    await renderEditor()

    openRow('3/4 sit-up')
    tapInSheet('Replace exercise')
    pickExercise('barbell clean and press')

    expect(/** @type {HTMLInputElement} */ (within(topSheet()).getByRole('textbox', { name: 'Notes and cues' })).value).toBe('')
    tapInSheet('Add to routine')

    expect(routine().ex[0].id).toBe('0028')
    expect(routine().ex[0]).not.toHaveProperty('notes')
  })

  it('seeds from the replaced slot\'s own past Target when a Routine holds the exercise twice', async () => {
    const current = useStore.getState().S
    useStore.getState().replaceState({
      ...current,
      routines: [{
        ...current.routines[0],
        ex: [
          { id: '0025', sets: 3, reps: 5, weight: 100, mode: 'reps' },
          { id: '0025', sets: 3, reps: 10, weight: 60, mode: 'reps' },
        ],
      }],
      workouts: [{
        id: 'w-dup',
        date: '2026-10-01',
        routineId: 'r-test-1',
        entries: [
          { id: '0025', target: { sets: 3, reps: 5, weight: 100, mode: 'reps' }, sets: [{ weight: 100, r: 5, done: true }] },
          { id: '0025', target: { sets: 3, reps: 10, weight: 60, mode: 'reps' }, sets: [{ weight: 60, r: 10, done: true }] },
        ],
      }],
    })
    await renderEditor()

    fireEvent.click(screen.getAllByText('barbell bench press')[1])
    tapInSheet('Replace exercise')
    pickExercise('barbell bench press')

    expect(/** @type {HTMLInputElement} */ (sheetField('Reps')).value).toBe('10')
    expect(/** @type {HTMLInputElement} */ (sheetField('Weight (kg)')).value).toBe('60')
  })
})

describe('RoutineEdit exercise notes display and replacement', () => {
  it('renders a subtitle note preview only when an exercise has notes', async () => {
    seedProfile(s => {
      const r = s.routines.find(x => x.id === 'r-test-1')
      r.ex[0].notes = 'Seat 5, incline pin 2'
    })

    await renderEditor()

    expect(screen.getByRole('button', { name: '3/4 sit-up' }).textContent).toContain('Seat 5, incline pin 2')
    expect(screen.getAllByText('Seat 5, incline pin 2')).toHaveLength(1)
  })

})

describe('RoutineEdit menu', () => {
  it('asks before deleting the routine, then goes back to the list', async () => {
    await renderEditor()

    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    tapInSheet('Delete routine')
    expect(within(topSheet()).getByRole('heading', { name: 'Delete routine?' })).toBeTruthy()
    expect(routine()).toBeDefined()

    await act(async () => { tapInSheet('Delete') })
    expect(useStore.getState().S.routines.find(x => x.id === 'r-test-1')).toBeUndefined()
    expect(mocks.nav).toHaveBeenCalledWith('/plan/routines', { replace: true })
  })

  it('offers the move keys only while moving, and not for a single exercise', async () => {
    await renderEditor()
    expect(screen.queryByRole('button', { name: 'Move up' })).toBeNull()
    startMoving()
    expect(screen.getAllByRole('button', { name: 'Move up' })).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Done moving' }))
    expect(screen.queryByRole('button', { name: 'Move up' })).toBeNull()

    await act(async () => { seedProfile(st => { st.routines[0].ex.length = 1 }) })
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    expect(/** @type {HTMLButtonElement} */ (within(topSheet()).getByRole('button', { name: 'Reorder and superset' })).disabled).toBe(true)
  })
})

describe('Routine rows keep their own targets', () => {
  it('keeps the middle row\'s target when that row moves down', async () => {
    const current = useStore.getState().S
    useStore.getState().replaceState({
      ...current,
      routines: [{
        ...current.routines[0],
        ex: [
          { id: '0025', sets: 3, reps: 5, weight: 60, mode: 'reps' },
          { id: '0025', sets: 4, reps: 8, weight: 80, mode: 'reps' },
          { id: '0025', sets: 2, reps: 12, weight: 40, mode: 'reps' },
        ],
      }],
    })
    await renderEditor()
    const targets = () => screen.getAllByRole('button', { name: 'barbell bench press' }).map(el => el.querySelector('.sm').textContent)
    expect(targets()).toEqual(['3 × 5', '4 × 8', '2 × 12'])

    startMoving()
    const moveDown = screen.getAllByRole('button', { name: 'Move down' })[1]
    moveDown.focus()
    await act(async () => { moveDown.click() })
    expect(document.activeElement).toBe(screen.getAllByRole('button', { name: 'Move down' })[2])

    fireEvent.click(screen.getByRole('button', { name: 'Done moving' }))
    expect(targets()).toEqual(['3 × 5', '2 × 12', '4 × 8'])
  })
})

describe('RoutineEdit reordering and superset pairing', () => {
  it('moves exercise down on move down click', async () => {
    await renderEditor()
    startMoving()

    const moveDownBtns = container.querySelectorAll('button[aria-label="Move down"]')
    expect(moveDownBtns.length).toBe(3)

    await act(async () => {
      moveDownBtns[0].click()
    })

    expect(openSheets()).toEqual([])
    const r = useStore.getState().S.routines.find(x => x.id === 'r-test-1')
    expect(r.ex[0].id).toBe('0002')
    expect(r.ex[1].id).toBe('0001')
  })

  it('moves exercise up on move up click, without opening its config', async () => {
    await renderEditor()
    startMoving()

    const moveUpBtns = screen.getAllByRole('button', { name: 'Move up' })
    expect(moveUpBtns).toHaveLength(3)
    fireEvent.click(moveUpBtns[2])

    expect(openSheets()).toEqual([])
    expect(routine().ex.map(e => e.id)).toEqual(['0001', '0003', '0002'])
  })

  it('shows no message when the first exercise is moved up or the last one down', async () => {
    await renderEditor()
    startMoving()
    const before = routine().ex.map(e => e.id)

    fireEvent.click(screen.getAllByRole('button', { name: 'Move up' })[0])
    fireEvent.click(screen.getAllByRole('button', { name: 'Move down' }).at(-1))

    expect(useUI.getState().toastMsg).toBe('')
    expect(routine().ex.map(e => e.id)).toEqual(before)
  })

  it('toggles superset link with above on superset button click', async () => {
    await renderEditor()
    startMoving()

    const linkBtns = linkKeys()
    expect(linkBtns).toHaveLength(2)

    await act(async () => {
      linkBtns[1].click()
    })

    expect(openSheets()).toEqual([])
    const r = useStore.getState().S.routines.find(x => x.id === 'r-test-1')
    expect(r.ex[1].group).toBeDefined()
    expect(r.ex[2].group).toBe(r.ex[1].group)
  })
})

describe('RoutineEdit metadata changes', () => {
  it('renames routine on input change', async () => {
    await act(async () => { root.render(<RoutineEdit />) })

    const input = screen.getByRole('textbox', { name: 'Routine name' })
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      setter.call(input, 'Chest & Triceps')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })

    const r = useStore.getState().S.routines.find(x => x.id === 'r-test-1')
    expect(r.name).toBe('Chest & Triceps')
  })
})

describe('RoutineEdit round trip: pick, save, read the routine', () => {
  it('Progression stores the rule picked, the one shown when the routine has none included', async () => {
    await act(async () => { root.render(<RoutineEdit />) })
    expect(leafTexts(buttonNamed(container, 'Progression'))).toContain('Linear progression')
    expect(routine()).not.toHaveProperty('prog')

    await pick(container, 'Progression', 'Linear progression')

    expect(routine().prog).toBe('linear')
  })

  it('Icon stores the glyph picked, the one shown included', async () => {
    await renderEditor()
    const pickIcon = async name => {
      fireEvent.click(screen.getByRole('button', { name: 'More' }))
      tapInSheet('Pick an icon')
      await act(async () => { tapInSheet(name) })
    }

    await pickIcon('Arm')
    expect(routine().icon).toBe('arm')

    await pickIcon('Dumbbell')
    expect(routine().icon).toBe('dumbbell')
  })

  it('Superset with above pairs the two exercises, and a second tap stores no group on either', async () => {
    await renderEditor()
    startMoving()

    await act(async () => { linkKeys()[1].click() })
    const sg = routine().ex[1].group
    expect(sg).toBeTruthy()
    expect(routine().ex[2].group).toBe(sg)
    expect(linkKeys()[1].getAttribute('aria-pressed')).toBe('true')

    await act(async () => { linkKeys()[1].click() })
    expect(routine().ex[2]).not.toHaveProperty('sg')
    expect(routine().ex.map(e => e.group)).toEqual(['sg-0-1', 'sg-0-1', undefined])
  })
})

describe('RoutineEdit header, cover and rename', () => {
  it('shows the routine the address names, not the first in the list', async () => {
    const current = useStore.getState().S
    useStore.getState().replaceState({
      ...current,
      routines: [
        { id: 'r-other', name: 'Other Day', icon: 'barbell', ex: [] },
        { ...current.routines[0], name: 'Target Day' },
      ],
    })
    await act(async () => { root.render(<RoutineEdit />) })

    expect(/** @type {HTMLInputElement} */ (screen.getByRole('textbox', { name: 'Routine name' })).value).toBe('Target Day')
  })

  it('sends the lifter back to the Routines when the routine is missing, and stays when it appears', async () => {
    const current = useStore.getState().S
    useStore.getState().replaceState({ ...current, routines: [] })
    await renderEditor()

    expect(mocks.nav.mock.calls.filter(call => call[0] === '/plan/routines')).toHaveLength(1)

    await act(async () => {
      seedProfile(s => { s.routines = [{ id: 'r-test-1', name: 'Push Day', icon: 'barbell', ex: [] }] })
    })

    expect(/** @type {HTMLInputElement} */ (screen.getByRole('textbox', { name: 'Routine name' })).value).toBe('Push Day')
    expect(mocks.nav.mock.calls.filter(call => call[0] === '/plan/routines')).toHaveLength(1)
  })

  it('the back key goes to the Routines', async () => {
    await renderEditor()

    fireEvent.click(screen.getByRole('button', { name: 'Routines' }))

    expect(mocks.nav).toHaveBeenCalledWith('/plan/routines')
  })

  it('the back key returns to the screen that opened the routine', async () => {
    mocks.route = { state: { from: '/plan' } }
    await renderEditor()

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))

    expect(mocks.nav).toHaveBeenCalledWith('/plan')
  })

  it.each([
    [{}, 'Push Day will be removed. Workouts you’ve logged are kept.'],
    [{ 1: 'r-test-1' }, 'Push Day will be removed, and Monday becomes a rest day. Workouts you’ve logged are kept.'],
    [{ 0: 'r-test-1', 1: 'r-test-1', 4: 'r-test-1' }, 'Push Day will be removed, and Monday, Thursday and Sunday become rest days. Workouts you’ve logged are kept.'],
  ])('the delete warning names the days that become rest: %j', async (week, warning) => {
    seedProfile(s => { s.week = week })
    await renderEditor()
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    tapInSheet('Delete routine')

    expect(topSheet().textContent).toContain(warning)
  })

  it.each([
    ['untouched', {}, s => s, false],
    ['given an exercise', { ex: [{ id: '0001', sets: 3, reps: 8 }] }, s => s, true],
    ['named', { name: 'Arms' }, s => s, true],
    ['given a day', {}, s => { s.week = { 2: 'r-test-1' } }, true],
    ['given one date', {}, s => { s.dayPlan = { '2026-02-16': 'r-test-1' } }, true],
  ])('a new routine left %s', async (_, over, mutate, kept) => {
    seedProfile(s => { s.workouts = []; s.routines = [{ id: 'r-test-1', name: 'New routine', icon: DEFAULT_GLYPH, ex: [], ...over }]; mutate(s) })
    await act(async () => { root.render(<StrictMode><RoutineEdit /></StrictMode>) })
    expect(routine(), 'still there while open').toBeDefined()

    await act(async () => { root.render(null) })

    expect(!!routine()).toBe(kept)
  })

  it('a name of only spaces falls back to Routine', async () => {
    await renderEditor()

    fireEvent.change(screen.getByRole('textbox', { name: 'Routine name' }), { target: { value: '   ' } })

    expect(routine().name).toBe('Routine')
  })

  it('shows what it trains only when the routine has exercises', async () => {
    await renderEditor()
    expect(screen.getByRole('heading', { name: 'What it trains' })).toBeTruthy()

    await act(async () => {
      for (let left = routine().ex.length; left > 0; left--) useStore.getState().actRoutine({ type: 'removeExercise', routineId: 'r-test-1', index: 0 })
    })

    expect(screen.queryByRole('heading', { name: 'What it trains' })).toBeNull()
    expect(screen.getByText('Add your first exercise to use this routine.')).toBeTruthy()
  })

  it('names every muscle it trains, the most worked first', async () => {
    const current = useStore.getState().S
    useStore.getState().replaceState({
      ...current,
      routines: [{
        ...current.routines[0],
        ex: ['0025', '0028', '0001', '0002', '0003'].map(id => ({ id, sets: 4, reps: 8, weight: 10, mode: 'reps' })),
      }],
    })
    await renderEditor()

    const trained = screen.getByRole('heading', { name: 'What it trains' }).parentElement.querySelector('p').textContent
    expect(trained).toMatch(/^Abs, chest, quads, front delts, triceps, obliques, .*glutes/)
  })

  it('labels only the first exercise of a superset', async () => {
    await renderEditor()

    expect(screen.getAllByText('Superset with the next one')).toHaveLength(1)
  })
})
