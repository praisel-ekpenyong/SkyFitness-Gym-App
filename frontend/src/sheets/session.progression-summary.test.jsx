// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { FinishSummary, finishWorkout } from './session.jsx'
import { useStore } from '../store/useStore.js'
import { DEF } from '../lib/profile/index.ts'
import { useUI } from '../store/useUI.js'
import { setNav } from '../platform/nav.ts'

let container
let root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  setNav(() => {})

  useStore.setState({
    S: {
      ...DEF,
      unit: 'kg',
      routines: [
        {
          id: 'routine-push',
          name: 'Push Day',
          ex: [
            { id: '0025', sets: 3, reps: 5, weight: 60, prog: 'linear' },
            { id: '0047', sets: 3, reps: 12, repsMin: 8, weight: 24, prog: 'double' },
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

describe('FinishSummary Progression Summary', () => {
  it('keeps the starting Routine policy after finishing, when the Routine was changed mid-workout', async () => {
    useStore.setState(state => ({ S: { ...state.S, routines: [{ id: 'r1', name: 'Push', icon: 'x', prog: 'linear', ex: [{ id: '0025', sets: 1, reps: 5, weight: 60 }] }] } }))
    useStore.getState().act({ type: 'begin', routineId: 'r1' })
    useStore.getState().act({ type: 'toggle', entry: 0, set: 0 }, () => {})
    useStore.getState().actRoutine({ type: 'setProgression', routineId: 'r1', prog: 'off' })

    await act(async () => { finishWorkout() })
    await act(async () => { root.render(useUI.getState().sheets.at(-1).render(vi.fn())) })

    expect(container.querySelector('[aria-label="Progression summary"]').textContent).toContain('62.5')
  })

  it('lists an exercise trained twice as two rows without clashing row keys', async () => {
    const errors = vi.spyOn(console, 'error')
    const slot = (reps, weight) => ({
      id: '0025',
      target: { sets: 1, reps, weight, prog: 'linear' },
      sets: [{ weight: weight, r: reps, done: true }],
    })
    const w = { id: 'w-twice', date: '2026-10-30', start: 1000, end: 2000, routineId: 'routine-push', entries: [slot(5, 100), slot(10, 60)] }

    await act(async () => {
      root.render(<FinishSummary w={w} prs={[]} close={vi.fn()} />)
    })

    expect(container.querySelectorAll('[aria-label="Progression summary"] [role="listitem"]')).toHaveLength(2)
    expect(errors.mock.calls.flat().join(' ')).not.toContain('same key')
  })

  it('renders dedicated Progression section between Records and BodyMap when trained exercises exist', async () => {
    const w = {
      id: 'w-1',
      date: '2026-10-30',
      start: 1000,
      end: 2000,
      routineId: 'routine-push',
      entries: [
        {
          id: '0025',
          target: { sets: 3, reps: 5, weight: 60, prog: 'linear' },
          sets: [
            { weight: 60, r: 5, done: true },
            { weight: 60, r: 5, done: true },
            { weight: 60, r: 5, done: true },
          ],
        },
      ],
    }

    await act(async () => {
      root.render(<FinishSummary w={w} prs={['0025']} close={vi.fn()} />)
    })

    const card = container.querySelector('.progression-summary')
    expect(card).not.toBeNull()
    expect(card.getAttribute('aria-label')).toBe('Progression summary')

    expect(container.textContent).toContain('Progression')

    const prSection = container.querySelector('.finish-records .row')
    const bodyMap = container.querySelector('svg.bodymap, [aria-label*="muscle"], .bodymap')
    expect(prSection).not.toBeNull()
    expect(prSection.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(bodyMap).not.toBeNull()
    expect(card.compareDocumentPosition(bodyMap) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('excludes exercises with zero performed work sets from the progression summary', async () => {
    const w = {
      id: 'w-1',
      date: '2026-10-30',
      start: 1000,
      end: 2000,
      routineId: 'routine-push',
      entries: [
        {
          id: '0025',
          target: { sets: 3, reps: 5, weight: 60, prog: 'linear' },
          sets: [
            { weight: 60, r: 5, done: true },
          ],
        },
        {
          id: '0047',
          target: { sets: 3, reps: 12, repsMin: 8, weight: 24, prog: 'double' },
          sets: [
            { weight: 24, r: 10, done: false },
            { weight: 24, r: 10, done: false },
          ],
        },
      ],
    }

    await act(async () => {
      root.render(<FinishSummary w={w} prs={[]} close={vi.fn()} />)
    })

    const card = container.querySelector('.progression-summary')
    expect(card).not.toBeNull()
    expect(card.textContent.toLowerCase()).toContain('barbell bench press')
    expect(card.textContent.toLowerCase()).not.toContain('barbell incline bench press')
  })

  it('omits the progression summary section entirely when no exercises have performed work sets', async () => {
    const w = {
      id: 'w-1',
      date: '2026-10-30',
      start: 1000,
      end: 2000,
      entries: [
        {
          id: '0025',
          target: { sets: 3, reps: 5, weight: 60 },
          sets: [
            { weight: 60, r: 5, done: false },
            { weight: 60, r: 5, done: false },
          ],
        },
      ],
    }

    await act(async () => {
      root.render(<FinishSummary w={w} prs={[]} close={vi.fn()} />)
    })

    expect(container.querySelector('.progression-summary')).toBeNull()
    expect(container.querySelector('.sec')?.textContent).not.toBe('Progression')
  })

  it('highlights load increases (kind === up) with old and new working loads and advance indicator', async () => {
    const w = {
      id: 'w-1',
      date: '2026-10-30',
      start: 1000,
      end: 2000,
      routineId: 'routine-push',
      entries: [
        {
          id: '0025',
          target: { sets: 3, reps: 5, weight: 60, prog: 'linear' },
          sets: [
            { weight: 60, r: 5, done: true },
            { weight: 60, r: 5, done: true },
            { weight: 60, r: 5, done: true },
          ],
        },
      ],
    }

    await act(async () => {
      root.render(<FinishSummary w={w} prs={[]} close={vi.fn()} />)
    })

    const card = container.querySelector('.progression-summary')
    expect(card).not.toBeNull()
    expect(card.textContent.toLowerCase()).toContain('barbell bench press')
    expect(card.textContent).toContain('Linear progression')
    expect(card.textContent).toContain('60 kg → 62.5 kg (+2.5 kg)')

    const arrow = card.querySelector('svg')
    expect(arrow).not.toBeNull()

    const piBody = card.querySelector('.pi-body')
    expect(piBody).not.toBeNull()
    expect(piBody.className).toBe('row pi-body up')

    const item = card.querySelector('[role="listitem"]')
    expect(item).not.toBeNull()
    expect(item.getAttribute('aria-label')).toContain('60 kg → 62.5 kg (+2.5 kg)')
  })

  it('displays next target rep aim for double progression rep climb', async () => {
    const w = {
      id: 'w-1',
      date: '2026-10-30',
      start: 1000,
      end: 2000,
      routineId: 'routine-push',
      entries: [
        {
          id: '0047',
          target: { sets: 3, reps: 12, repsMin: 8, weight: 24, prog: 'double' },
          sets: [
            { weight: 24, r: 9, done: true },
            { weight: 24, r: 9, done: true },
            { weight: 24, r: 9, done: true },
          ],
        },
      ],
    }

    await act(async () => {
      root.render(<FinishSummary w={w} prs={[]} close={vi.fn()} />)
    })

    const card = container.querySelector('.progression-summary')
    expect(card).not.toBeNull()
    expect(card.textContent.toLowerCase()).toContain('barbell incline bench press')
    expect(card.textContent).toContain('Double progression')
    expect(card.textContent).toContain('Aim for 10 reps at 24 kg')
  })

  it('displays constructive coaching context on deload without punitive failure language', async () => {
    const priorWorkouts = [
      {
        id: 'w-prev-1',
        date: '2026-10-20',
        entries: [
          {
            id: '0025',
            target: { sets: 3, reps: 5, weight: 100, prog: 'linear' },
            sets: [{ weight: 100, r: 3, done: true }],
          },
        ],
      },
      {
        id: 'w-prev-2',
        date: '2026-10-25',
        entries: [
          {
            id: '0025',
            target: { sets: 3, reps: 5, weight: 100, prog: 'linear' },
            sets: [{ weight: 100, r: 3, done: true }],
          },
        ],
      },
    ]

    useStore.setState({
      S: {
        ...useStore.getState().S,
        workouts: priorWorkouts,
      },
    })

    const w = {
      id: 'w-current',
      date: '2026-10-30',
      start: 1000,
      end: 2000,
      entries: [
        {
          id: '0025',
          target: { sets: 3, reps: 5, weight: 100, prog: 'linear' },
          sets: [{ weight: 100, r: 3, done: true }],
        },
      ],
    }

    await act(async () => {
      root.render(<FinishSummary w={w} prs={[]} close={vi.fn()} />)
    })

    const card = container.querySelector('.progression-summary')
    expect(card).not.toBeNull()
    expect(card.textContent).toContain('Deload to 90 kg')
    expect(card.textContent).not.toContain('to reset and rebuild')

    const piBody = card.querySelector('.pi-body')
    expect(piBody).not.toBeNull()
    expect(piBody.className).toBe('row pi-body')
    expect(piBody.classList.contains('deload')).toBe(false)
    expect(piBody.classList.contains('up')).toBe(false)

    expect(card.textContent.toLowerCase()).not.toContain('failed')
    expect(card.textContent.toLowerCase()).not.toContain('failure')
    expect(card.textContent.toLowerCase()).not.toContain('penalty')
  })

  it('displays double progression drop with down arrow and neutral styling', async () => {
    const w = {
      id: 'w-drop',
      date: '2026-10-30',
      start: 1000,
      end: 2000,
      routineId: 'routine-push',
      entries: [
        {
          id: '0047',
          target: { sets: 3, reps: 12, repsMin: 8, weight: 24, prog: 'double', inc: 2 },
          sets: [
            { weight: 24, r: 6, done: true },
            { weight: 24, r: 6, done: true },
            { weight: 24, r: 5, done: true },
          ],
        },
      ],
    }

    await act(async () => {
      root.render(<FinishSummary w={w} prs={[]} close={vi.fn()} />)
    })

    const card = container.querySelector('.progression-summary')
    expect(card).not.toBeNull()
    expect(card.textContent).toContain('Drop 2 kg, back to 8 reps')

    const piBody = card.querySelector('.pi-body')
    expect(piBody).not.toBeNull()
    expect(piBody.className).toBe('row pi-body')
    expect(piBody.classList.contains('deload')).toBe(false)
    expect(piBody.classList.contains('up')).toBe(false)
  })

  it('displays constructive volume consolidation context on hold', async () => {
    const w = {
      id: 'w-1',
      date: '2026-10-30',
      start: 1000,
      end: 2000,
      entries: [
        {
          id: '0025',
          target: { sets: 3, reps: 5, weight: 60, prog: 'linear' },
          sets: [
            { weight: 60, r: 4, done: true },
          ],
        },
      ],
    }

    await act(async () => {
      root.render(<FinishSummary w={w} prs={[]} close={vi.fn()} />)
    })

    const card = container.querySelector('.progression-summary')
    expect(card).not.toBeNull()
    expect(card.textContent).toContain('Hold at 60 kg to solidify volume')
  })

  it('renders multiple trained exercises with clean accessible labels and badges', async () => {
    const w = {
      id: 'w-1',
      date: '2026-10-30',
      start: 1000,
      end: 2000,
      routineId: 'routine-push',
      entries: [
        {
          id: '0025',
          target: { sets: 3, reps: 5, weight: 60, prog: 'linear' },
          sets: [
            { weight: 60, r: 5, done: true },
            { weight: 60, r: 5, done: true },
            { weight: 60, r: 5, done: true },
          ],
        },
        {
          id: '0047',
          target: { sets: 3, reps: 12, repsMin: 8, weight: 24, prog: 'double' },
          sets: [
            { weight: 24, r: 9, done: true },
            { weight: 24, r: 9, done: true },
            { weight: 24, r: 9, done: true },
          ],
        },
      ],
    }

    await act(async () => {
      root.render(<FinishSummary w={w} prs={[]} close={vi.fn()} />)
    })

    const items = container.querySelectorAll('.progression-summary [role="listitem"]')
    expect(items.length).toBe(2)

    expect(items[0].getAttribute('aria-label').toLowerCase()).toContain('barbell bench press')
    expect(items[0].textContent).toContain('60 kg → 62.5 kg (+2.5 kg)')

    expect(items[1].getAttribute('aria-label').toLowerCase()).toContain('barbell incline bench press')
    expect(items[1].textContent).toContain('Aim for 10 reps at 24 kg')
  })

  it('highlights Greyskull LP double weight increment on doubling AMRAP target reps', async () => {
    const w = {
      id: 'w-1',
      date: '2026-10-30',
      start: 1000,
      end: 2000,
      entries: [
        {
          id: '0025',
          target: { sets: 3, reps: 5, weight: 60, prog: 'greyskull' },
          sets: [
            { weight: 60, r: 5, done: true },
            { weight: 60, r: 5, done: true },
            { weight: 60, r: 10, done: true },
          ],
        },
      ],
    }

    await act(async () => {
      root.render(<FinishSummary w={w} prs={[]} close={vi.fn()} />)
    })

    const card = container.querySelector('.progression-summary')
    expect(card).not.toBeNull()
    expect(card.textContent.toLowerCase()).toContain('barbell bench press')
    expect(card.textContent).toContain('Greyskull LP')
    expect(card.textContent).toContain('60 kg → 65 kg (+5 kg)')
  })

  it('integrates with finishWorkout() lifecycle and surfaces progression summary in opened sheet', async () => {
    useStore.setState({
      S: {
        ...useStore.getState().S,
        active: {
          id: 'active-1',
          date: '2026-10-30',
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
                { weight: 60, r: 5, done: true },
                { weight: 60, r: 5, done: true },
                { weight: 60, r: 5, done: true },
              ],
              target: { sets: 3, reps: 5, weight: 60, prog: 'linear' },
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

    const card = container.querySelector('.progression-summary')
    expect(card).not.toBeNull()
    expect(card.textContent.toLowerCase()).toContain('barbell bench press')
    expect(card.textContent).toContain('Linear progression')
    expect(card.textContent).toContain('60 kg → 62.5 kg (+2.5 kg)')
  })
})

describe('FinishSummary tiles', () => {
  const tiles = () => Object.fromEntries([...container.querySelectorAll('.finish-kpis .tile')]
    .map(tile => [tile.querySelector('.l').textContent, tile]))

  it('shows each figure with a small unit and no repeated word', async () => {
    const w = {
      id: 'w-tiles', date: '2026-10-30', start: 0, end: 66 * 60000, routineId: 'routine-push',
      entries: [{
        id: '0025',
        target: { sets: 3, reps: 5, weight: 60, prog: 'linear' },
        sets: [
          { weight: 40, r: 5, done: true, phase: 'warmup' },
          { weight: 140, r: 5, done: true },
          { weight: 140, r: 5, done: true },
          { weight: 140, r: 5, done: true },
        ],
      }],
    }
    await act(async () => { root.render(<FinishSummary w={w} prs={[]} close={vi.fn()} />) })
    const { Duration, Volume, Sets, Records } = tiles()

    expect(Duration.querySelector('.v').textContent).toBe('1h 6m')
    expect([...Duration.querySelectorAll('.v .u')].map(u => u.textContent)).toEqual(['h', 'm'])
    expect(Volume.querySelector('.v').textContent).toBe('2,100 kg')
    expect(Volume.querySelector('.v .u').textContent.trim()).toBe('kg')
    expect(Sets.querySelector('.v').textContent).toBe('3')
    expect(Sets.querySelector('.s').textContent).toBe('1 warm-up')
    expect(Records.querySelector('.v').textContent).toBe('0')
  })
})
