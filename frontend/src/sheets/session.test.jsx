// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest'
import { fireEvent, within } from '@testing-library/react'
import { FinishSummary, ExerciseNoteSheet, startFlow, workoutCompleteSheet, finishWorkout, replaceActiveExerciseFlow } from './session.tsx'
import { pickExercise, sheetField, tapInSheet, topSheet } from '../test/sheet-host.jsx'
import SessionMuscleDistribution from '../components/SessionMuscleDistribution.tsx'
import Modals from '../components/Modals.tsx'
import { useStore } from '../store/useStore.ts'
import { seedProfile } from '../test/seed-profile.js'
import { DEF } from '../lib/profile/index.ts'
import { useUI } from '../store/useUI.ts'
import { setNav } from '../platform/nav.ts'
import { todayISO } from '../lib/dates.ts'
import { pinOf } from '../lib/active-workout.ts'

let container
let root
let navTarget = null
const screen = () => within(container)

beforeAll(async () => {
  await import('../lib/body-paths.js')
})

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  navTarget = null
  setNav(dest => { navTarget = dest })

  useStore.setState({
    S: {
      ...DEF,
      unit: 'kg',
      workouts: [],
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

describe('SessionMuscleDistribution Component', () => {
  it('renders distribution rows with proportional load bars, effective sets and subtitle breakdowns', async () => {
    const workout = {
      id: 'w-1',
      date: '2026-03-01',
      start: 1000,
      end: 3000,
      entries: [
        {
          id: '0025',
          sets: [
            { weight: 100, r: 8, done: true },
            { weight: 100, r: 8, done: true },
            { weight: 100, r: 8, done: true },
          ],
        },
      ],
    }

    await act(async () => {
      root.render(<SessionMuscleDistribution workout={workout} />)
    })

    const rows = container.querySelectorAll('.smd-row')
    expect(rows.length).toBe(3)

    expect(rows[0].textContent).toContain('Chest')
    expect(rows[0].textContent).toContain('3 sets')
    expect(rows[0].textContent).toContain('3 direct sets')
    const chestBar = rows[0].querySelector('.bar i')
    expect(chestBar?.style.width).toBe('100%')

    expect(rows[1].textContent).toContain('Front delts')
    expect(rows[1].textContent).toContain('1.2 sets')
    expect(rows[1].textContent).toContain('1.2 assist (3 compound sets)')
    const shouldersBar = rows[1].querySelector('.bar i')
    expect(shouldersBar?.style.width).toBe('40%')

    expect(rows[2].textContent).toContain('Triceps')
    expect(rows[2].textContent).toContain('1.2 sets')
    expect(rows[2].textContent).toContain('1.2 assist (3 compound sets)')
    const tricepsBar = rows[2].querySelector('.bar i')
    expect(tricepsBar?.style.width).toBe('40%')
  })

  it('renders direct + assist subtitle when a muscle receives both primary and compound support', async () => {
    const workout = {
      id: 'w-combo',
      date: '2026-03-01',
      start: 1000,
      end: 3000,
      entries: [
        {
          id: '0025',
          sets: [
            { weight: 80, r: 5, done: true },
            { weight: 80, r: 5, done: true },
            { weight: 80, r: 5, done: true },
          ],
        },
        {
          id: '0018',
          sets: [
            { weight: 20, r: 10, done: true },
            { weight: 20, r: 10, done: true },
          ],
        },
      ],
    }

    await act(async () => {
      root.render(<SessionMuscleDistribution workout={workout} />)
    })

    const tricepsRow = Array.from(container.querySelectorAll('.smd-row')).find(r => r.textContent.includes('Triceps'))
    expect(tricepsRow).toBeTruthy()
    expect(tricepsRow?.textContent).toContain('2 direct + 1.2 assist (3 compound sets)')
    expect(tricepsRow?.textContent).toContain('3.2 sets')
  })

  it('renders singular 1 compound set when exactly one compound set supports the muscle', async () => {
    const workout = {
      entries: [
        {
          id: '0025',
          sets: [{ weight: 80, r: 5, done: true }],
        },
        {
          id: '0018',
          sets: [{ weight: 20, r: 10, done: true }, { weight: 20, r: 10, done: true }],
        },
      ],
    }
    await act(async () => {
      root.render(<SessionMuscleDistribution workout={workout} />)
    })
    const tricepsRow = Array.from(container.querySelectorAll('.smd-row')).find(r => r.textContent.includes('Triceps'))
    expect(tricepsRow?.textContent).toContain('2 direct + 0.4 assist (1 compound set)')
  })

  it('renders singular 1 direct set and singular assist-only 1 compound set', async () => {
    const workout = {
      entries: [
        {
          id: '0025',
          sets: [{ weight: 80, r: 5, done: true }],
        },
      ],
    }
    await act(async () => {
      root.render(<SessionMuscleDistribution workout={workout} />)
    })
    const chestRow = Array.from(container.querySelectorAll('.smd-row')).find(r => r.textContent.includes('Chest'))
    expect(chestRow?.textContent).toContain('1 direct set')
    expect(within(chestRow).getByText('1 set')).toBeTruthy()

    const tricepsRow = Array.from(container.querySelectorAll('.smd-row')).find(r => r.textContent.includes('Triceps'))
    expect(tricepsRow?.textContent).toContain('0.4 assist (1 compound set)')
  })

  it('names a trained muscle by its effective sets and an untrained one as not trained', async () => {
    const workout = {
      id: 'w-labels',
      entries: [
        {
          id: '0025',
          sets: [{ weight: 100, r: 8, done: true }, { weight: 100, r: 8, done: true }],
        },
      ],
    }

    await act(async () => {
      root.render(<SessionMuscleDistribution workout={workout} />)
    })
    await act(async () => {
      await new Promise(r => setTimeout(r, 100))
    })

    expect(within(container).getByRole('button', { name: 'Chest, 2.0 effective sets' })).toBeTruthy()
    expect(within(container).getByRole('button', { name: 'Calves, not trained' })).toBeTruthy()
  })

  it('toggles selection on the row and shares it with the BodyMap', async () => {
    const workout = {
      id: 'w-1',
      entries: [
        {
          id: '0025',
          sets: [{ weight: 80, r: 8, done: true }],
        },
      ],
    }

    await act(async () => {
      root.render(<SessionMuscleDistribution workout={workout} />)
    })
    await act(async () => {
      await new Promise(r => setTimeout(r, 100))
    })

    const rows = container.querySelectorAll('.smd-row')
    const chestRow = Array.from(rows).find(r => r.textContent.includes('Chest'))
    const chestOnMap = within(container).getByRole('button', { name: 'Chest, 1.0 effective sets' })
    expect(chestRow?.getAttribute('aria-pressed')).toBe('false')
    expect(chestOnMap.getAttribute('aria-pressed')).toBe('false')

    await act(async () => {
      chestRow?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(chestRow?.getAttribute('aria-pressed')).toBe('true')
    expect(chestOnMap.getAttribute('aria-pressed')).toBe('true')

    await act(async () => {
      chestOnMap.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(chestRow?.getAttribute('aria-pressed')).toBe('false')
    expect(chestOnMap.getAttribute('aria-pressed')).toBe('false')
  })

  it('limits to top 4 muscles by default and expands via accessible disclosure button when >4 muscles', async () => {
    const workout = {
      id: 'w-fullbody',
      entries: [
        {
          id: '0025',
          sets: [{ weight: 100, r: 5, done: true }, { weight: 100, r: 5, done: true }],
        },
        {
          id: '0043',
          sets: [{ weight: 120, r: 5, done: true }, { weight: 120, r: 5, done: true }],
        },
      ],
    }

    await act(async () => {
      root.render(<SessionMuscleDistribution workout={workout} />)
    })

    const initialRows = container.querySelectorAll('.smd-row')
    expect(initialRows.length).toBe(4)

    const toggleBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent.includes('Show all'))
    expect(toggleBtn).toBeTruthy()
    expect(toggleBtn?.textContent).toContain('Show all (6)')
    expect(toggleBtn?.getAttribute('aria-expanded')).toBe('false')

    await act(async () => {
      toggleBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    const expandedRows = container.querySelectorAll('.smd-row')
    expect(expandedRows.length).toBe(6)

    const collapseBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent.includes('Show less'))
    expect(collapseBtn).toBeTruthy()
    expect(collapseBtn?.getAttribute('aria-expanded')).toBe('true')

    await act(async () => {
      collapseBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(container.querySelectorAll('.smd-row').length).toBe(4)
  })

  it('words a lone direct set and a lone assist exactly, with no direct share on the assist row', async () => {
    const workout = {
      id: 'w-exact-words',
      entries: [{ id: '0025', sets: [{ weight: 80, r: 5, done: true }] }],
    }
    await act(async () => {
      root.render(<SessionMuscleDistribution workout={workout} />)
    })

    const rows = within(container).getAllByRole('button').filter(b => !b.getAttribute('aria-label'))
    const rowFor = name => rows.find(r => r.textContent.startsWith(name))
    expect(rowFor('Chest')?.textContent).toBe('Chest1 direct set1 set')
    expect(rowFor('Triceps')?.textContent).toBe('Triceps0.4 assist (1 compound set)0.4 sets')
  })

  it('lists all four rows with no Show all key when the distribution has exactly four muscles', async () => {
    const workout = {
      id: 'w-four',
      entries: [{
        id: 'weighted',
        muscleWeights: { biceps: 1, triceps: 1, chest: 1, calves: 1 },
        sets: [{ weight: 10, r: 8, done: true }, { weight: 10, r: 8, done: true }],
      }],
    }

    await act(async () => {
      root.render(<SessionMuscleDistribution workout={workout} />)
    })

    const rows = within(container).getAllByRole('button').filter(b => !b.getAttribute('aria-label'))
    expect(rows).toHaveLength(4)
    expect(within(container).queryByRole('button', { name: /Show all/ })).toBeNull()
  })

  it('shades the BodyMap and lists the rows from one distribution for a bodypart-only custom', async () => {
    seedProfile(s => {
      s.customEx = [{ id: 'c-back', name: 'Old Pull', bodyPart: 'back', eq: 'custom', custom: true }]
    })
    const workout = {
      entries: [{ id: 'c-back', sets: [{ done: true }, { done: true }] }],
    }

    await act(async () => {
      root.render(<SessionMuscleDistribution workout={workout} />)
    })
    await act(async () => {
      await new Promise(r => setTimeout(r, 100))
    })

    expect(within(container).getByRole('button', { name: 'Lats, 2.0 effective sets' })).toBeTruthy()
    expect(within(container).getByRole('button', { name: 'Upper back, 0.8 effective sets' })).toBeTruthy()
    expect(within(container).getByRole('button', { name: 'Lower back, 0.8 effective sets' })).toBeTruthy()

    const rows = within(container).getAllByRole('button').filter(b => !b.getAttribute('aria-label'))
    expect(rows).toHaveLength(3)
    const rowFor = name => rows.find(r => r.textContent.startsWith(name))
    expect(rowFor('Lats')?.textContent).toContain('2 direct sets')
    expect(rowFor('Lats')?.textContent).toContain('2 sets')
    expect(rowFor('Upper back')?.textContent).toContain('0.8 assist (2 compound sets)')
    expect(rowFor('Upper back')?.textContent).toContain('0.8 sets')
    expect(rowFor('Lower back')?.textContent).toContain('0.8 assist (2 compound sets)')
    expect(rowFor('Lower back')?.textContent).toContain('0.8 sets')
  })

  it('renders fallback notice when workout has zero completed work sets', async () => {
    const workout = {
      entries: [
        {
          id: '0025',
          sets: [
            { weight: 50, r: 10, done: true, phase: 'warmup' },
            { weight: 100, r: 8, done: false },
          ],
        },
      ],
    }

    await act(async () => {
      root.render(<SessionMuscleDistribution workout={workout} />)
    })

    expect(container.textContent).toContain('No performed work sets in this session')
    expect(container.querySelectorAll('.smd-row').length).toBe(0)
  })
})

describe('FinishSummary with SessionMuscleDistribution', () => {
  it('renders SessionMuscleDistribution companion below BodyMap with bidirectional selection', async () => {
    const w = {
      id: 'w-summary',
      date: '2026-03-01',
      start: 1000,
      end: 4000,
      entries: [
        {
          id: '0025',
          sets: [
            { weight: 80, r: 8, done: true },
            { weight: 80, r: 8, done: true },
          ],
        },
      ],
    }

    await act(async () => {
      root.render(<FinishSummary w={w} prs={[]} close={vi.fn()} />)
    })
    await act(async () => {
      await new Promise(r => setTimeout(r, 100))
    })

    expect(container.textContent).toContain('What you just trained')

    const dist = container.querySelector('.session-muscle-distribution')
    expect(dist).toBeTruthy()

    const rows = dist?.querySelectorAll('.smd-row')
    expect(rows?.length).toBe(3)
    expect(rows?.[0].textContent).toContain('Chest')

    await act(async () => {
      rows?.[0].dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(rows?.[0].getAttribute('aria-pressed')).toBe('true')

    await act(async () => {
      rows?.[0].dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(rows?.[0].getAttribute('aria-pressed')).toBe('false')
  })
})

describe('FinishSummary lifts', () => {
  const finish = async (entries, before = []) => {
    /** @type {any} */
    const w = { id: 'w-lifts', date: '2026-03-01', start: 5000, end: 9000, entries }
    useStore.setState({ S: { ...useStore.getState().S, workouts: [...before, w] } })
    await act(async () => { root.render(<FinishSummary w={w} prs={[]} close={vi.fn()} />) })
    return container.textContent
  }
  const dips = sets => ({ id: '0251', target: { sets: 2, reps: 10 }, sets })
  const plank = { id: '2135', target: { mode: 'time', sets: 1, sec: 45 }, sets: [{ sec: 45, weight: 0, done: true }] }

  it('lists lifts without added weight by their reps, and gives every lift its unit', async () => {
    const text = await finish([
      { id: '0025', target: { sets: 1, reps: 5 }, sets: [{ weight: 100, r: 5, done: true }] },
      dips([{ weight: 0, r: 10, done: true }, { weight: 0, r: 12, done: true }]), plank,
    ])
    expect(text).toContain('500kg')
    expect(text).toMatch(/barbell bench press100kg/i)
    expect(text).toMatch(/chest dip12reps/i)
    expect(text).toMatch(/weighted front plank45s/i)
  })

  it('lists a lift done without weight today though it was loaded before', async () => {
    const loaded = { id: 'w-old', date: '2026-02-01', start: 1000, end: 2000, entries: [dips([{ weight: 10, r: 6, done: true }])] }
    expect(await finish([dips([{ weight: 0, r: 9, done: true }])], [loaded])).toMatch(/chest dip9reps/i)
  })

  it('totals reps when no weight was lifted, and sets when there were no reps', async () => {
    expect(await finish([dips([{ weight: 0, r: 10, done: true }, { weight: 0, r: 8, done: true }])])).toContain('done18reps')
    expect(await finish([plank])).toContain('done1set')
  })
})

describe('FinishSummary records', () => {
  it('marks a new Record and a best estimated 1RM beside its exercise, and counts one new best', async () => {
    const w = {
      id: 'w-records', date: '2026-03-01', start: 1000, end: 4000,
      entries: [{ id: '0025', sets: [{ weight: 100, r: 5, done: true }] }],
    }
    useStore.setState({ S: { ...useStore.getState().S, workouts: [w] } })
    await act(async () => {
      root.render(<FinishSummary w={w} prs={['0025']} e1prs={[{ id: '0025', est: 112.5 }]} close={vi.fn()} />)
    })
    expect(screen().getByText('New record')).toBeTruthy()
    expect(screen().getByText(/^Best estimated 1RM: 112\.5\skg$/)).toBeTruthy()
    expect(screen().getByText('1 new best')).toBeTruthy()
    expect(container.textContent).not.toMatch(/\bPRs?\b/)
  })
})

describe('FinishSummary heading', () => {
  const workoutWithSets = sets => ({
    id: 'w-tiles', date: '2026-03-01', start: 0, end: 40 * 60000,
    entries: [{ id: '0025', sets }],
  })
  const finishRender = async w => {
    await act(async () => { root.render(<FinishSummary w={w} prs={[]} close={vi.fn()} />) })
  }

  it('names the finished workout, with its volume, sets and time', async () => {
    await finishRender({ ...workoutWithSets([{ weight: 80, r: 5, done: true }]), name: 'Push Day' })
    expect(screen().getByRole('heading', { name: /^Push Day\s*done$/ })).toBeTruthy()
    expect(container.querySelector('.done-num').textContent).toBe('400kg')
    expect(screen().getByText('Total weight lifted')).toBeTruthy()
    expect(screen().getByText('1 set, 40 min')).toBeTruthy()
  })

  it('says only done when the workout has no name', async () => {
    await finishRender(workoutWithSets([{ weight: 80, r: 5, done: true }]))
    expect(screen().getByRole('heading', { name: 'done' })).toBeTruthy()
  })

  it('shows no warm-up line when no warm-up was performed', async () => {
    await finishRender(workoutWithSets([{ weight: 80, r: 5, done: true }]))
    expect(screen().queryByText(/warm-up/)).toBeNull()
  })

  it('shows a singular warm-up line for one performed warm-up', async () => {
    await finishRender(workoutWithSets([
      { weight: 20, r: 10, done: true, phase: 'warmup' },
      { weight: 80, r: 5, done: true },
    ]))
    expect(screen().getByText('1 warm-up')).toBeTruthy()
  })

  it('shows a plural warm-ups line for two performed warm-ups', async () => {
    await finishRender(workoutWithSets([
      { weight: 20, r: 10, done: true, phase: 'warmup' },
      { weight: 40, r: 10, done: true, phase: 'warmup' },
      { weight: 80, r: 5, done: true },
    ]))
    expect(screen().getByText('2 warm-ups')).toBeTruthy()
  })
})

describe('FinishSummary records section', () => {
  const w = {
    id: 'w-records-only', date: '2026-03-01', start: 1000, end: 4000,
    entries: [{ id: '0025', sets: [{ weight: 100, r: 5, done: true }] }],
  }
  beforeEach(() => { useStore.setState({ S: { ...useStore.getState().S, workouts: [w] } }) })

  it('shows the best estimated 1RM line on its own when there is no new Record', async () => {
    await act(async () => { root.render(<FinishSummary w={w} prs={[]} e1prs={[{ id: '0025', est: 112.5 }]} close={vi.fn()} />) })

    expect(container.textContent).toMatch(/Best estimated 1RM: 112\.5\skg/)
    expect(container.textContent).not.toContain('New record')
  })

  it('shows no records section when there is neither a Record nor a best estimated 1RM', async () => {
    await act(async () => { root.render(<FinishSummary w={w} prs={[]} close={vi.fn()} />) })

    expect(container.textContent).not.toContain('New record')
    expect(container.textContent).not.toContain('Best estimated 1RM:')
  })
})

describe('FinishSummary routine sync labels', () => {
  const w = {
    id: 'w-sync-labels', date: '2026-03-01', start: 1000, end: 4000,
    entries: [
      { id: '0025', sets: [{ weight: 80, r: 5, done: true }] },
      { id: '0026', sets: [{ weight: 60, r: 5, done: true }] },
    ],
  }
  const withRoutines = routines => useStore.setState({
    S: { ...useStore.getState().S, routines },
  })
  const syncRender = async routineSync => {
    await act(async () => { root.render(<FinishSummary w={w} prs={[]} routineSync={routineSync} close={vi.fn()} />) })
  }

  it('labels a replaced, removed, reordered, superset and unlinked superset change', async () => {
    withRoutines([{ id: 'routine-push', name: 'Push Day', ex: [{ id: '0025' }, { id: '0026' }, { id: '0027' }] }])
    await syncRender({
      hasDiff: true, routineId: 'routine-push', routineName: 'Push Day',
      changes: [
        { kind: 'replaced', ids: ['0025', '0026'] },
        { kind: 'removed', ids: ['0027'] },
        { kind: 'reordered', ids: [] },
        { kind: 'superset', ids: ['0025', '0026'] },
        { kind: 'unlinkedSuperset', ids: ['0025', '0027'] },
      ],
    })

    for (const label of [
      '⇄ Replaced Barbell bench press → Barbell bench squat',
      '− Barbell bent over row',
      '⇅ Reordered',
      'Superset: Barbell bench press + Barbell bench squat',
      'Unlinked superset: Barbell bench press + Barbell bent over row',
    ]) expect(screen().getByText(label), label).toBeTruthy()
  })

  it('names a change from the workout entry, then the originating routine, when both carry the exercise', async () => {
    withRoutines([
      { id: 'routine-other', name: 'Other Day', ex: [{ id: '0027', name: 'Wrong Routine Row' }] },
      { id: 'routine-push', name: 'Push Day', ex: [{ id: 'c-gone', name: 'Routine Only Lift' }] },
    ])
    await act(async () => {
      root.render(<FinishSummary
        w={{ ...w, entries: [{ id: '0025', name: 'Workout Snap Bench', sets: [{ weight: 80, r: 5, done: true }] }] }}
        prs={[]}
        routineSync={{
          hasDiff: true, routineId: 'routine-push', routineName: 'Push Day',
          changes: [
            { kind: 'added', ids: ['0025'] },
            { kind: 'removed', ids: ['c-gone'] },
          ],
        }}
        close={vi.fn()}
      />)
    })

    expect(screen().getByText('+ Workout Snap Bench')).toBeTruthy()
    expect(screen().getByText('− Routine Only Lift')).toBeTruthy()
  })

  it('falls back to the exercise id for a change whose exercise is in neither the workout nor the routine', async () => {
    withRoutines([{ id: 'routine-push', name: 'Push Day', ex: [] }])
    await syncRender({
      hasDiff: true, routineId: 'missing-routine', routineName: 'Push Day',
      changes: [{ kind: 'removed', ids: ['c-gone'] }],
    })

    expect(screen().getByText('− C-gone')).toBeTruthy()
  })

  it('shows the update card with no change tags when the diff lists no changes', async () => {
    withRoutines([{ id: 'routine-push', name: 'Push Day', ex: [] }])
    await syncRender({
      hasDiff: true, routineId: 'routine-push', routineName: 'Push Day', changes: [],
    })

    expect(screen().getByRole('switch', { name: 'Update routine “Push Day”' })).toBeTruthy()
    expect(container.textContent).not.toContain('Replaced')
  })
})

describe('startFlow', () => {
  const seedProfile = bodyweight => useStore.setState({
    S: {
      ...DEF,
      unit: 'kg',
      workouts: [],
      routines: [{ id: 'routine-push', name: 'Push Day', ex: [{ id: '0025', sets: 3, reps: 5, weight: 80 }] }],
      bodyweight,
      active: null,
    },
  })

  it('starts straight away with today’s weigh-in weight when the lifter already weighed in today', async () => {
    seedProfile([{ date: todayISO(), weight: 82.5, t: 1 }])

    await act(async () => { startFlow('routine-push') })

    const active = useStore.getState().S.active
    expect(active.routineId).toBe('routine-push')
    expect(active.bw).toBe(82.5)
    expect(active.entries.map(e => e.id)).toEqual(['0025'])
    expect(useUI.getState().sheets).toEqual([])
    expect(navTarget).toBe('/workout')
  })

  it('asks for a check-in first when the latest weigh-in is not today, then starts with the entered weight', async () => {
    seedProfile([{ date: '2000-01-01', weight: 82.5, t: 1 }])
    await act(async () => { root.render(<Modals />) })

    await act(async () => { startFlow('routine-push') })

    expect(useStore.getState().S.active).toBeNull()
    expect(screen().getByRole('heading', { level: 3 }).textContent).toBe('Quick check-in')

    fireEvent.change(screen().getByRole('textbox', { name: 'Body weight (kg)' }), { target: { value: '81.4' } })
    fireEvent.click(screen().getByRole('button', { name: 'Save and start workout' }))

    const active = useStore.getState().S.active
    expect(active.routineId).toBe('routine-push')
    expect(active.bw).toBe(81.4)
    expect(useUI.getState().sheets).toEqual([])
    expect(navTarget).toBe('/workout')
  })

  it('starts straight away, with no body weight, when the lifter turned the question off', async () => {
    seedProfile([{ date: '2000-01-01', weight: 82.5, t: 1 }])
    useStore.getState().actProfile({ type: 'setField', field: 'askWeighIn', value: false })

    await act(async () => { startFlow('routine-push') })

    expect(useUI.getState().sheets).toEqual([])
    expect(useStore.getState().S.active).toMatchObject({ routineId: 'routine-push', bw: null })
    expect(useStore.getState().S.bodyweight).toHaveLength(1)
    expect(navTarget).toBe('/workout')
  })

  it.each([
    ['the cross', () => fireEvent.click(screen().getByRole('button', { name: 'Close' }))],
    ['Escape', () => fireEvent.keyDown(window, { key: 'Escape' })],
  ])('closes the check-in with %s and starts nothing', async (_, dismiss) => {
    seedProfile([{ date: '2000-01-01', weight: 82.5, t: 1 }])
    await act(async () => { root.render(<Modals />) })
    await act(async () => { startFlow('routine-push') })
    await act(async () => { dismiss() })

    expect(useUI.getState().sheets).toEqual([])
    expect(useStore.getState().S.active).toBeNull()
    expect(useStore.getState().S.bodyweight).toHaveLength(1)
  })

  it('starts without a weigh-in when there is no weigh-in yet and the lifter skips the check-in', async () => {
    seedProfile([])
    await act(async () => { root.render(<Modals />) })

    await act(async () => { startFlow('routine-push') })
    fireEvent.click(screen().getByRole('button', { name: 'Start without weighing in' }))

    const active = useStore.getState().S.active
    expect(active.routineId).toBe('routine-push')
    expect(active.bw).toBeNull()
    expect(navTarget).toBe('/workout')
  })
})

describe('ExerciseNoteSheet', () => {
  const withEntries = entries => useStore.setState({
    S: { ...useStore.getState().S, active: { id: 'a1', date: '2026-03-01', start: 1000, cur: 0, entries } },
  })
  const renderNote = async (entryIdx, close) => {
    await act(async () => {
      root.render(<ExerciseNoteSheet entryIdx={entryIdx} pin={pinOf(useStore.getState().S.active, entryIdx)} close={close} />)
    })
  }

  it('shows the existing note for the exercise and saves the edited note', async () => {
    withEntries([{ id: '0025', notes: 'seat 5', sets: [{ weight: 80, r: 5, done: false }] }])
    const close = vi.fn()
    await renderNote(0, close)

    expect(screen().getByRole('heading', { level: 3 }).textContent).toBe('Note · barbell bench press')
    const field = screen().getByRole('textbox', { name: 'Exercise note' })
    expect(field.value).toBe('seat 5')
    expect(container.textContent).toContain('6/500')

    fireEvent.change(field, { target: { value: 'seat 6' } })
    fireEvent.click(screen().getByRole('button', { name: 'Save note' }))

    expect(useStore.getState().S.active.entries[0].notes).toBe('seat 6')
    expect(close).toHaveBeenCalledTimes(1)
    expect(useUI.getState().toastMsg).toBe('')
  })

  it('names an exercise the catalogue no longer knows by its id and offers no Clear note without a note', async () => {
    withEntries([{ id: 'gone-id', sets: [{ weight: 80, r: 5, done: false }] }])
    await renderNote(0, vi.fn())

    expect(screen().getByRole('heading', { level: 3 }).textContent).toBe('Note · gone-id')
    expect(screen().getByRole('textbox', { name: 'Exercise note' }).value).toBe('')
    expect(screen().queryByRole('button', { name: 'Clear note' })).toBeNull()
  })

  it('clears an existing note', async () => {
    withEntries([{ id: '0025', notes: 'seat 5', sets: [{ weight: 80, r: 5, done: false }] }])
    const close = vi.fn()
    await renderNote(0, close)

    fireEvent.click(screen().getByRole('button', { name: 'Clear note' }))

    expect(useStore.getState().S.active.entries[0].notes).toBeUndefined()
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('closes itself and renders nothing when the entry is gone', async () => {
    const close = vi.fn()
    await renderNote(0, close)

    expect(container.textContent).toBe('')
    expect(close).toHaveBeenCalled()
  })

  it('closes itself when the entry goes away while the sheet is open', async () => {
    withEntries([{ id: '0025', sets: [{ weight: 80, r: 5, done: false }] }])
    const close = vi.fn()
    await renderNote(0, close)
    expect(close).not.toHaveBeenCalled()

    useStore.setState({ S: { ...useStore.getState().S, active: null } })
    await act(async () => { root.render(<ExerciseNoteSheet entryIdx={0} pin={undefined} close={close} />) })

    expect(container.textContent).toBe('')
    expect(close).toHaveBeenCalledTimes(1)
  })
})

describe('workoutCompleteSheet', () => {
  it('keeps going with a toast when the lifter chooses to continue', async () => {
    await act(async () => { root.render(<Modals />) })

    await act(async () => { workoutCompleteSheet() })

    expect(useUI.getState().sheets.at(-1).kind).toBe('center')
    expect(screen().getByRole('heading', { level: 3 }).textContent).toBe("That's the whole workout!")
    expect(container.textContent).toContain('Every exercise done — great work. Finish up, or keep going and add another exercise.')
    fireEvent.click(screen().getByRole('button', { name: 'Continue workout' }))

    expect(useUI.getState().sheets).toEqual([])
    expect(useUI.getState().toastMsg).toBe('Keep going — tap “Exercise” at the top to add one')
  })

  it('finishes the workout into a locked full summary sheet when the lifter chooses to finish', async () => {
    seedProfile(s => {
      s.active = {
        id: 'active', name: 'Push Day', start: Date.now(), cur: 0,
        entries: [{ id: '0025', target: { mode: 'reps', reps: 5, weight: 100, bodyweight: false }, sets: [{ weight: 100, r: 8, done: true }] }],
      }
    })
    await act(async () => { root.render(<Modals />) })

    await act(async () => { workoutCompleteSheet() })
    fireEvent.click(screen().getByRole('button', { name: 'Finish workout' }))

    const sheet = useUI.getState().sheets.at(-1)
    expect(sheet.kind).toBe('full')
    expect(sheet.locked).toBe(true)
    expect(screen().getByRole('heading', { name: /^Push Day\s*done$/ })).toBeTruthy()
    expect(useStore.getState().S.active).toBeNull()
    expect(useStore.getState().S.workouts).toHaveLength(1)
  })
})

describe('finishWorkout gates', () => {
  const setActiveEntries = entries => useStore.setState({
    S: {
      ...useStore.getState().S,
      workouts: [],
      active: { id: 'active', name: 'Push Day', start: Date.now(), cur: 0, entries },
    },
  })

  it('does nothing when there is no active workout to finish', async () => {
    await act(async () => { finishWorkout() })

    expect(useUI.getState().sheets).toEqual([])
    expect(useStore.getState().S.workouts).toEqual([])
  })

  it('saves no workout with nothing checked off, and discards it only when asked', async () => {
    setActiveEntries([{ id: '0025', target: { mode: 'reps', reps: 5, weight: 100 }, sets: [{ weight: 100, r: 5, done: false }] }])
    await act(async () => { root.render(<Modals />) })

    await act(async () => { finishWorkout() })

    expect(useStore.getState().S.active).not.toBeNull()
    expect(screen().getByRole('heading', { level: 3 }).textContent).toBe('Nothing logged yet')
    fireEvent.click(screen().getByRole('button', { name: 'Keep going' }))
    expect(useStore.getState().S.active).not.toBeNull()

    await act(async () => { finishWorkout() })
    fireEvent.click(screen().getByRole('button', { name: 'Discard workout' }))

    expect(useStore.getState().S.active).toBeNull()
    expect(useStore.getState().S.workouts).toEqual([])
    expect(navTarget).toBe('/home')
  })

  it('asks before finishing a warm-ups-only workout, and finishes when confirmed', async () => {
    setActiveEntries([{
      id: '0025', target: { mode: 'reps', reps: 5, weight: 100 },
      sets: [{ weight: 40, r: 5, done: true, phase: 'warmup' }, { weight: 100, r: 5, done: false }],
    }])
    await act(async () => { root.render(<Modals />) })

    await act(async () => { finishWorkout() })

    expect(screen().getByRole('heading', { level: 3 }).textContent).toBe('Only warm-ups logged so far')

    fireEvent.click(screen().getByRole('button', { name: 'Finish anyway' }))

    expect(useStore.getState().S.active).toBeNull()
    expect(useStore.getState().S.workouts).toHaveLength(1)
    expect(screen().getByRole('heading', { name: /^Push Day\s*done$/ })).toBeTruthy()
  })

  it('counts a single unchecked set in the singular when finishing early', async () => {
    setActiveEntries([{ id: '0025', target: { mode: 'reps', reps: 5, weight: 100 }, sets: [{ weight: 100, r: 5, done: true }, { weight: 100, r: 5, done: false }] }])
    await act(async () => { root.render(<Modals />) })

    await act(async () => { finishWorkout() })

    expect(screen().getByRole('heading', { level: 3 }).textContent).toBe('Finish early?')
    expect(container.textContent).toContain('1 set still to do')
    expect(container.textContent).not.toContain('1 sets still to do')
  })

  it('opens no summary when the workout changed while the finish confirmation was open', async () => {
    setActiveEntries([{ id: '0025', target: { mode: 'reps', reps: 5, weight: 100 }, sets: [{ weight: 100, r: 5, done: true }, { weight: 100, r: 5, done: false }] }])
    await act(async () => { root.render(<Modals />) })

    await act(async () => { finishWorkout() })
    expect(screen().getByRole('heading', { level: 3 }).textContent).toBe('Finish early?')

    useStore.setState({ S: { ...useStore.getState().S, active: null } })
    fireEvent.click(screen().getByRole('button', { name: 'Finish workout' }))

    expect(useUI.getState().sheets).toEqual([])
    expect(useStore.getState().S.workouts).toEqual([])
    expect(screen().queryByRole('heading', { name: 'Workout logged' })).toBeNull()
  })
})

describe('replaceActiveExerciseFlow', () => {
  const entryWith = sets => ({ id: '1001', target: { sets: sets.length, reps: 5 }, sets })
  const setActive = (entries, extra = {}) => useStore.setState({
    S: {
      ...useStore.getState().S,
      workouts: [],
      active: { id: 'active', name: 'Session', start: Date.now(), cur: 0, routineId: null, entries },
      ...extra,
    },
  })
  const renderModals = async () => { await act(async () => { root.render(<Modals />) }) }

  it('refuses to run without the view sender', async () => {
    expect(() => replaceActiveExerciseFlow(0, undefined)).toThrow("Replacing an exercise needs the view's sender")
    expect(useUI.getState().sheets).toEqual([])
  })

  it('does nothing without an active workout', async () => {
    const send = vi.fn()
    await act(async () => { replaceActiveExerciseFlow(0, send) })

    expect(send).not.toHaveBeenCalled()
    expect(useUI.getState().sheets).toEqual([])
  })

  it('does nothing for an entry index the workout does not have', async () => {
    setActive([entryWith([{ weight: 60, r: 5, done: false }])])
    await renderModals()
    const send = vi.fn()

    await act(async () => { replaceActiveExerciseFlow(5, send) })

    expect(send).not.toHaveBeenCalled()
    expect(useUI.getState().sheets).toEqual([])
  })

  it('still opens the picker when the workout changed while the performed-entry confirmation was open', async () => {
    setActive([entryWith([{ weight: 60, r: 5, done: true }])], { routines: [{ id: 'routine-legs', name: 'Leg Day', ex: [] }] })
    await renderModals()
    const send = vi.fn(() => ({ ok: true }))

    await act(async () => { replaceActiveExerciseFlow(0, send) })
    expect(within(topSheet()).getByRole('heading', { level: 3 }).textContent).toBe('Replace band single leg split squat?')

    useStore.setState({ S: { ...useStore.getState().S, active: null } })
    tapInSheet('Replace')

    expect(within(topSheet()).getByRole('heading', { level: 3 }).textContent).toBe('Add exercise')
  })

  it('seeds the replacement config from the entry sets when it has no work sets, follows the active routine, and toasts when the sender returns nothing', async () => {
    setActive(
      [entryWith([
        { weight: 40, r: 8, done: false, phase: 'warmup' },
        { weight: 80, r: 8, done: false, phase: 'warmup' },
      ])],
      {
        routines: [
          { id: 'routine-other', name: 'Wrong Day', prog: 'off', ex: [] },
          { id: 'routine-legs', name: 'Leg Day', prog: 'double', ex: [{ id: '1001', sets: 3 }] },
        ],
      },
    )
    useStore.setState({ S: { ...useStore.getState().S, active: { ...useStore.getState().S.active, routineId: 'routine-legs' } } })
    await renderModals()
    const send = vi.fn(() => undefined)

    await act(async () => { replaceActiveExerciseFlow(0, send) })
    pickExercise('band lying straight leg raise')

    expect(within(topSheet()).getByRole('heading', { level: 3 }).textContent).toBe('band lying straight leg raise')
    expect(sheetField('Sets').value).toBe('2')
    expect(within(topSheet()).getByText('Follow the routine (Double progression)')).toBeTruthy()

    tapInSheet('Replace')

    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][0]).toMatchObject({ type: 'replaceExercise', entry: 0, exId: '1002', target: { sets: 2 } })
    expect(useUI.getState().toastMsg).toBe('The workout changed. Try again.')
    expect(useUI.getState().sheets).toEqual([])
  })

  it('still seeds the replacement config when the workout changed while the picker was open', async () => {
    setActive([entryWith([{ weight: 60, r: 5, done: false }])])
    await renderModals()
    const send = vi.fn(() => ({ ok: true }))

    await act(async () => { replaceActiveExerciseFlow(0, send) })

    useStore.setState({ S: { ...useStore.getState().S, active: null } })
    pickExercise('band lying straight leg raise')

    expect(within(topSheet()).getByRole('heading', { level: 3 }).textContent).toBe('band lying straight leg raise')
    expect(sheetField('Sets').value).toBe('1')
  })
})
