// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { FinishSummary, finishWorkout } from './session.tsx'
import { useStore } from '../store/useStore.ts'
import { DEF } from '../lib/profile/index.ts'
import { useUI } from '../store/useUI.ts'
import { setNav } from '../platform/nav.ts'

let container
let root
let navTarget = null

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  navTarget = null
  setNav(dest => { navTarget = dest })

  useStore.setState({
    S: {
      ...DEF,
      routines: [
        {
          id: 'routine-push',
          name: 'Push Day',
          ex: [
            { id: '0025', sets: 3 },
          ],
        },
      ],
      workouts: [],
      exWeights: {},
      active: null,
    },
  })
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })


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

describe('FinishSummary Routine Sync UI Integration', () => {
  /** @type {import('../lib/types.ts').Workout} */
  const dummyWorkout = {
    id: 'w-1',
    date: '2026-10-29',
    start: 1000,
    end: 2000,
    routineId: 'routine-push',
    name: 'Push Day',
    bw: null,
    entries: [
      { id: '0025', target: { id: '0025', sets: 3 }, sets: Array.from({ length: 4 }, () => ({ weight: 80, r: 5, done: true, phase: 'work' })) },
      { id: '0026', target: { id: '0026', sets: 3 }, sets: Array.from({ length: 3 }, () => ({ weight: 60, r: 5, done: true, phase: 'work' })) },
    ],
  }

  /** @type {import('../lib/active-finish.ts').RoutineSync} */
  const routineSyncWithDiff = {
    hasDiff: true,
    routineId: 'routine-push',
    routineName: 'Push Day',
    workoutId: 'w-1',
    entries: dummyWorkout.entries,
    changes: [
      { kind: 'added', ids: ['0026'] },
      { kind: 'sets', ids: ['0025'], from: 3, to: 4 },
    ],
  }

  it('renders routine update card with accessible toggle and change badges when routine diff is present', async () => {
    const close = vi.fn()
    await act(async () => {
      root.render(<FinishSummary w={dummyWorkout} prs={[]} routineSync={routineSyncWithDiff} close={close} />)
    })

    const card = container.querySelector('.sync-card')
    expect(card).not.toBeNull()

    expect(card.textContent).toContain('Update routine “Push Day”')

    const toggle = card.querySelector('button[role="switch"]')
    expect(toggle).not.toBeNull()
    expect(toggle.getAttribute('aria-label')).toBe('Update routine “Push Day”')
    expect(toggle.getAttribute('aria-checked')).toBe('false')

    const badges = Array.from(card.querySelectorAll('.tag'))
    expect(badges.length).toBe(2)
    expect(badges[0].textContent).toBe('+ Barbell bench squat')
    expect(badges[1].textContent).toBe('Barbell bench press: 3 → 4 sets')

    const niceBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent.includes('Done'))
    expect(niceBtn).not.toBeNull()
    expect(niceBtn.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
  })

  it('omits routine update card entirely when routineSync is null or hasDiff is false', async () => {
    const close = vi.fn()
    await act(async () => {
      root.render(<FinishSummary w={dummyWorkout} prs={[]} routineSync={null} close={close} />)
    })

    const switchBtn = container.querySelector('button[role="switch"]')
    expect(switchBtn).toBeNull()

    await act(async () => {
      root.render(<FinishSummary w={dummyWorkout} prs={[]} routineSync={{ hasDiff: false }} close={close} />)
    })
    expect(container.querySelector('button[role="switch"]')).toBeNull()
  })

  it('leaves routines untouched when dismissed with toggle off', async () => {
    const close = vi.fn()
    await act(async () => {
      root.render(<FinishSummary w={dummyWorkout} prs={[]} routineSync={routineSyncWithDiff} close={close} />)
    })

    const niceBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent.includes('Done'))
    await act(async () => {
      niceBtn.click()
    })

    const routine = useStore.getState().S.routines.find(r => r.id === 'routine-push')
    expect(routine.ex).toEqual([{ id: '0025', sets: 3 }])

    expect(close).toHaveBeenCalledTimes(1)
    expect(navTarget).toBe('/home')

    expect(useUI.getState().toastMsg).not.toContain('Push Day')
  })

  it('commits routine update and emits confirmation toast when dismissed with toggle turned on', async () => {
    useStore.setState({ S: { ...useStore.getState().S, workouts: [dummyWorkout] } })
    const close = vi.fn()
    await act(async () => {
      root.render(<FinishSummary w={dummyWorkout} prs={[]} routineSync={routineSyncWithDiff} close={close} />)
    })

    const toggle = container.querySelector('button[role="switch"]')
    await act(async () => {
      toggle.click()
    })
    expect(toggle.getAttribute('aria-checked')).toBe('true')

    const niceBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent.includes('Done'))
    await act(async () => {
      niceBtn.click()
    })

    const routine = useStore.getState().S.routines.find(r => r.id === 'routine-push')
    expect(routine.ex.map(({ rowId, ...rest }) => rest)).toEqual([
      { id: '0025', sets: 4 },
      { id: '0026', sets: 3 },
    ])
    expect(routine.ex.every(e => typeof e.rowId === 'string' && e.rowId)).toBe(true)

    expect(useUI.getState().toastMsg).toBe('Routine “Push Day” updated')

    expect(close).toHaveBeenCalledTimes(1)
    expect(navTarget).toBe('/home')
  })

  it('adds an exercise the lifter put in the workout but never logged', async () => {
    useStore.setState({ S: { ...useStore.getState().S, workouts: [dummyWorkout] } })
    const unlogged = { id: '0043', target: { id: '0043', sets: 2, reps: 8 }, sets: [] }
    /** @type {import('../lib/active-finish.ts').RoutineSync} */
    const routineSync = { ...routineSyncWithDiff, entries: [...dummyWorkout.entries, unlogged], changes: [{ kind: 'added', ids: ['0026', '0043'] }] }
    await act(async () => {
      root.render(<FinishSummary w={dummyWorkout} prs={[]} routineSync={routineSync} close={vi.fn()} />)
    })

    await act(async () => { container.querySelector('button[role="switch"]').click() })
    const doneBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent.includes('Done'))
    await act(async () => { doneBtn.click() })

    const routine = useStore.getState().S.routines.find(r => r.id === 'routine-push')
    expect(routine.ex.map(e => e.id)).toEqual(['0025', '0026', '0043'])
  })

  it('says the routine was not updated when the routine update is refused on dismiss, and leaves the routine untouched', async () => {
    const close = vi.fn()
    await act(async () => {
      root.render(<FinishSummary w={dummyWorkout} prs={[]} routineSync={routineSyncWithDiff} close={close} />)
    })

    const toggle = container.querySelector('button[role="switch"]')
    await act(async () => { toggle.click() })
    const doneBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent.includes('Done'))
    await act(async () => { doneBtn.click() })

    const routine = useStore.getState().S.routines.find(r => r.id === 'routine-push')
    expect(routine.ex).toEqual([{ id: '0025', sets: 3 }])
    expect(useUI.getState().toastMsg).toBe('Routine “Push Day” was not updated')
    expect(close).toHaveBeenCalledTimes(1)
    expect(navTarget).toBe('/home')
  })

  it('leaves routines untouched when dismissed with the toggle off, even with the workout stored', async () => {
    useStore.setState({ S: { ...useStore.getState().S, workouts: [dummyWorkout] } })
    const close = vi.fn()
    await act(async () => {
      root.render(<FinishSummary w={dummyWorkout} prs={[]} routineSync={routineSyncWithDiff} close={close} />)
    })

    const doneBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent.includes('Done'))
    await act(async () => { doneBtn.click() })

    const routine = useStore.getState().S.routines.find(r => r.id === 'routine-push')
    expect(routine.ex).toEqual([{ id: '0025', sets: 3 }])
    expect(useUI.getState().toastMsg).toBe('')
    expect(close).toHaveBeenCalledTimes(1)
    expect(navTarget).toBe('/home')
  })

  it('integrates with finishWorkout(): computes routineSync and surfaces toggle in opened sheet', async () => {
    useStore.setState({
      S: {
        ...useStore.getState().S,
        active: {
          id: 'active-1',
          date: '2026-10-29',
          start: 1000,
          routineId: 'routine-push',
          name: 'Push Day',
          bw: null,
          unit: 'kg',
          cur: 0,
          entries: [
            {
              id: '0025',
              sets: [
                { weight: 80, r: 5, done: true },
                { weight: 80, r: 5, done: true },
                { weight: 80, r: 5, done: true },
                { weight: 80, r: 5, done: true },
              ],
              target: { sets: 3, reps: 5 },
            },
          ],
        },
      },
    })

    await act(async () => {
      finishWorkout()
    })

    const sheets = useUI.getState().sheets
    expect(sheets.length).toBe(1)

    const closeSheet = vi.fn()
    await act(async () => {
      root.render(sheets[0].render(closeSheet))
    })

    const toggle = container.querySelector('button[role="switch"]')
    expect(toggle).not.toBeNull()
    expect(toggle.getAttribute('aria-label')).toBe('Update routine “Push Day”')
    expect(toggle.getAttribute('aria-checked')).toBe('false')

    const badge = container.querySelector('.sync-card .tag')
    expect(badge?.textContent).toContain('4 sets')

    await act(async () => {
      toggle.click()
    })
    const niceBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent.includes('Done'))
    await act(async () => {
      niceBtn.click()
    })

    const updated = useStore.getState().S.routines.find(r => r.id === 'routine-push')
    expect(updated.ex[0].sets).toBe(4)
    expect(useUI.getState().toastMsg).toBe('Routine “Push Day” updated')
    expect(closeSheet).toHaveBeenCalled()
    expect(navTarget).toBe('/home')
  })

  it('detects in-session note updates as note updated in FinishSummary change tags, and committing updates S.routines', async () => {
    useStore.setState({
      S: {
        ...DEF,
        routines: [
          {
            id: 'routine-push',
            name: 'Push Day',
            ex: [
              { id: '0025', sets: 3, notes: 'Seat height 5' },
            ],
          },
        ],
        workouts: [],
        exWeights: {},
        active: {
          id: 'active-1',
          date: '2026-10-29',
          start: 1000,
          routineId: 'routine-push',
          name: 'Push Day',
          bw: null,
          unit: 'kg',
          cur: 0,
          entries: [
            {
              id: '0025',
              notes: 'Seat height 6, pin 8',
              sets: [
                { weight: 80, r: 5, done: true },
                { weight: 80, r: 5, done: true },
                { weight: 80, r: 5, done: true },
              ],
              target: { sets: 3, reps: 5, notes: 'Seat height 6, pin 8' },
            },
          ],
        },
      },
    })

    await act(async () => {
      finishWorkout()
    })

    const sheets = useUI.getState().sheets
    expect(sheets.length).toBe(1)

    const closeSheet = vi.fn()
    await act(async () => {
      root.render(sheets[0].render(closeSheet))
    })

    const badge = container.querySelector('.sync-card .tag')
    expect(badge).not.toBeNull()
    expect(badge.textContent).toBe('Barbell bench press: note updated')

    const toggle = container.querySelector('button[role="switch"]')
    await act(async () => {
      toggle.click()
    })
    const niceBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent.includes('Done'))
    await act(async () => {
      niceBtn.click()
    })

    const updated = useStore.getState().S.routines.find(r => r.id === 'routine-push')
    expect(updated.ex[0].notes).toBe('Seat height 6, pin 8')
    expect(useUI.getState().toastMsg).toBe('Routine “Push Day” updated')
    expect(closeSheet).toHaveBeenCalled()
    expect(navTarget).toBe('/home')
  })

  it('detects in-session note removal as note removed in FinishSummary change tags, and committing removes note in S.routines', async () => {
    useStore.setState({
      S: {
        ...DEF,
        routines: [
          {
            id: 'routine-push',
            name: 'Push Day',
            ex: [
              { id: '0025', sets: 3, notes: 'Old cue to remove' },
            ],
          },
        ],
        workouts: [],
        exWeights: {},
        active: {
          id: 'active-1',
          date: '2026-10-29',
          start: 1000,
          routineId: 'routine-push',
          name: 'Push Day',
          bw: null,
          unit: 'kg',
          cur: 0,
          entries: [
            {
              id: '0025',
              sets: [
                { weight: 80, r: 5, done: true },
                { weight: 80, r: 5, done: true },
                { weight: 80, r: 5, done: true },
              ],
              target: { sets: 3, reps: 5 },
            },
          ],
        },
      },
    })

    await act(async () => {
      finishWorkout()
    })

    const sheets = useUI.getState().sheets
    expect(sheets.length).toBe(1)

    const closeSheet = vi.fn()
    await act(async () => {
      root.render(sheets[0].render(closeSheet))
    })

    const badge = container.querySelector('.sync-card .tag')
    expect(badge).not.toBeNull()
    expect(badge.textContent).toBe('Barbell bench press: note removed')

    const toggle = container.querySelector('button[role="switch"]')
    await act(async () => {
      toggle.click()
    })
    const niceBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent.includes('Done'))
    await act(async () => {
      niceBtn.click()
    })

    const updated = useStore.getState().S.routines.find(r => r.id === 'routine-push')
    expect(updated.ex[0].notes).toBeUndefined()
    expect('notes' in updated.ex[0]).toBe(false)
  })

  it('words a set count that drops to one in the singular', async () => {
    const dropped = { ...routineSyncWithDiff, changes: [{ kind: 'sets', ids: ['0025'], from: 3, to: 1 }] }
    await act(async () => {
      root.render(<FinishSummary w={dummyWorkout} prs={[]} routineSync={dropped} close={vi.fn()} />)
    })

    expect(container.textContent).toContain('Barbell bench press: 3 → 1 set')
    expect(container.textContent).not.toContain('→ 1 sets')
  })
})
