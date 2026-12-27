// @vitest-environment happy-dom
import { act } from 'react'
import { fireEvent, within } from '@testing-library/react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest'
import { WorkoutDetail, workoutDetailSheet, Calendar, calendarSheet, RecapSheet, recapSheet, WorkoutRow, workoutRowData } from './sheets/history.tsx'
import { useStore } from './store/useStore.ts'
import { seedProfile } from './test/seed-profile.js'
import { DEF } from './lib/profile/index.ts'
import { useUI } from './store/useUI.ts'

let container
let root

const screen = () => within(container)
const render = async el => { await act(async () => { root.render(el) }) }
const entryBlockOf = name => screen().getByRole('region', { name })
const stats = () => [...container.querySelectorAll('dl > div')].map(d => [d.firstChild.textContent, d.lastChild.textContent])

beforeAll(async () => {
  await import('./lib/body-paths.js')
})

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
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

describe('WorkoutDetail', () => {
  it('opens its sheet by workout name', async () => {
    const w = {
      id: 'w-open', name: 'Push Day', date: '2026-03-01', start: 1000, end: 4000,
      entries: [{ id: '0025', sets: [{ weight: 100, r: 5, done: true }] }],
    }
    seedProfile(s => { s.workouts = [w] })
    workoutDetailSheet(w)
    const sheet = useUI.getState().sheets.at(-1)
    expect(sheet).toBeTruthy()
    await render(sheet.render(vi.fn()))
    expect(screen().getByRole('heading', { level: 1 }).textContent).toBe('Push Day')
  })

  it('shows the long date and body weight, then time, volume, sets and Records', async () => {
    const w = {
      id: 'w-sub', name: 'Push Day', date: '2026-03-01', start: 0, end: 90 * 60000, bw: 80,
      entries: [{ id: '0025', sets: [{ weight: 100, r: 5, done: true }] }],
    }
    seedProfile(s => { s.workouts = [w] })
    await render(<WorkoutDetail w={w} close={vi.fn()} />)
    expect(screen().getByText(/Sun 1 Mar/).textContent).toBe('Sun 1 Mar · Body weight 80\u00a0kg')
    expect(stats()).toEqual([['Time', '1h 30m'], ['Weight lifted', '500\u00a0kg'], ['Sets', '1'], ['Records', '0']])
  })

  it('marks only the exercise that set a Record, and draws a thumb only for a catalogued exercise', async () => {
    const earlier = {
      id: 'w-old', name: 'Push Day', date: '2026-02-01', start: 500, end: 900,
      entries: [
        { id: '0025', sets: [{ weight: 100, r: 5, done: true }] },
        { id: '0047', sets: [{ weight: 60, r: 8, done: true }] },
      ],
    }
    const w = {
      id: 'w-new', name: 'Push Day', date: '2026-03-01', start: 1000, end: 4000,
      entries: [
        { id: '0025', sets: [{ weight: 100, r: 5, done: true }] },
        { id: '0047', sets: [{ weight: 65, r: 8, done: true }] },
        { id: 'gone-exercise', sets: [{ weight: 10, r: 10, done: true }] },
      ],
    }
    seedProfile(s => { s.workouts = [earlier, w] })
    await render(<WorkoutDetail w={w} close={vi.fn()} />)

    const bench = entryBlockOf('Barbell bench press')
    expect(bench.textContent).not.toContain('Record')
    expect(bench.querySelector('img, svg')).toBeTruthy()

    const incline = entryBlockOf(/incline bench press/)
    expect(incline.textContent).toContain('Record')

    const gone = entryBlockOf(/Gone-exercise/)
    expect(gone.textContent).toContain('10\u00a0kg × 10')
    expect(gone.querySelector('img, svg')).toBeNull()
  })

  it('deletes the workout only after the danger confirm, then closes and toasts', async () => {
    const w = {
      id: 'w-del', name: 'Push Day', date: '2026-03-01', start: 1000, end: 91000,
      entries: [{ id: '0025', sets: [{ weight: 100, r: 5, done: true }] }],
    }
    seedProfile(s => { s.workouts = [w] })
    const close = vi.fn()
    await render(<WorkoutDetail w={w} close={close} />)
    expect(stats().slice(0, 2)).toEqual([['Time', '1 min'], ['Weight lifted', '500\u00a0kg']])

    fireEvent.click(screen().getByRole('button', { name: 'Delete workout' }))
    expect(useStore.getState().S.workouts).toHaveLength(1)
    expect(close).not.toHaveBeenCalled()

    const confirm = useUI.getState().sheets.at(-1)
    expect(confirm).toBeTruthy()
    await render(confirm.render(vi.fn()))
    expect(screen().getByText('Delete workout?')).toBeTruthy()
    expect(container.textContent).toContain('This removes it from your history for good.')

    fireEvent.click(screen().getByRole('button', { name: 'Delete' }))
    expect(useStore.getState().S.workouts).toHaveLength(0)
    expect(close).toHaveBeenCalledTimes(1)
    expect(useUI.getState().toastMsg).toBe('Workout deleted')
  })

  it('says the delete did not save for a Workout that is already gone', async () => {
    const w = { id: 'w-gone', name: 'Push Day', date: '2026-03-01', start: 1000, end: 4000, routineId: null, bw: null, entries: [] }
    seedProfile(s => { s.workouts = [w] })
    workoutDetailSheet(w)
    await render(useUI.getState().sheets.at(-1).render(vi.fn()))
    fireEvent.click(screen().getByRole('button', { name: 'Delete workout' }))
    await render(useUI.getState().sheets.at(-1).render(vi.fn()))
    seedProfile(s => { s.workouts = [] })
    fireEvent.click(screen().getByRole('button', { name: 'Delete' }))

    expect(useUI.getState().toastMsg).toBe('That didn’t save. Try again.')
  })

  const rowsOf = name => within(entryBlockOf(name)).getAllByRole('row').map(r => [...r.children].map(c => c.textContent))
  const show = async (entries, others = []) => {
    const w = { id: 'w-table', name: 'Push Day', date: '2026-03-01', start: 1000, end: 91000, routineId: null, bw: null, entries }
    seedProfile(s => { s.workouts = [...others, w] })
    await render(<WorkoutDetail w={w} close={vi.fn()} />)
  }

  it('lists each set with its effort, and a dash where none was given', async () => {
    await show([{ id: '0025', sets: [{ weight: 70, r: 5, rir: 0, done: true }, { weight: 70, r: 8, done: true }, { weight: 70, r: 8, done: false }] }])
    expect(rowsOf('Barbell bench press')).toEqual([
      ['Set', 'Weight and reps', 'RIR'], ['1', '70\u00a0kg × 5', '0'], ['2', '70\u00a0kg × 8', '—'],
    ])
  })

  it('leaves the effort column out when no set has one, and names the scale when sets mix two', async () => {
    await show([
      { id: '0025', sets: [{ weight: 70, r: 5, done: true }] },
      { id: '0047', sets: [{ weight: 50, r: 5, rir: 2, done: true }, { weight: 50, r: 5, rpe: 8.5, done: true }] },
    ])
    expect(rowsOf('Barbell bench press')[0]).toEqual(['Set', 'Weight and reps'])
    expect(rowsOf(/incline bench press/).map(r => r[2])).toEqual(['Effort', 'RIR 2', 'RPE 8.5'])
  })

  it('heads the table by what the sets hold', async () => {
    await show([
      { id: '0662', sets: [{ weight: 0, r: 15, done: true }] },
      { id: '3672', sets: [{ min: 20, speed: 9, done: true }] },
      { id: '0025', target: { mode: 'time' }, sets: [{ sec: 45, weight: 0, done: true }] },
    ])
    expect(screen().getAllByRole('table').map(table => within(table).getAllByRole('columnheader')[1].textContent)).toEqual(['Reps', 'Time and speed', 'Time'])
  })

  it('puts the Record on the set that made it', async () => {
    const earlier = { id: 'w-old', name: 'Push Day', date: '2026-02-01', start: 500, end: 900, routineId: null, bw: null, entries: [{ id: '0025', sets: [{ weight: 60, r: 5, done: true }] }] }
    await show([{ id: '0025', sets: [{ weight: 60, r: 5, done: true }, { weight: 65, r: 5, done: true }] }], [earlier])
    expect(rowsOf('Barbell bench press').slice(1).map(r => r[1])).toEqual(['60\u00a0kg × 5', '65\u00a0kg × 5Record'])
    expect(stats().at(-1)).toEqual(['Records', '1'])
  })

  it('splits the work by body region, largest first', async () => {
    await show([{ id: '0025', sets: [{ weight: 70, r: 5, done: true }] }])
    const split = screen().getByRole('heading', { name: 'Muscle split' }).parentElement
    expect(split.textContent).toMatch(/^Muscle splitChest\d+%/)
    const percents = split.textContent.match(/\d+(?=%)/g).map(Number)
    expect(percents.reduce((a, b) => a + b)).toBe(100)
    expect(percents).toEqual(percents.toSorted((a, b) => b - a))
  })

  it('shows no muscle split for a workout without trained muscles, and a dash for an unknown time', async () => {
    const w = { id: 'w-none', name: 'Push Day', date: '2026-03-01', start: 1000, end: 0, routineId: null, bw: null, entries: [] }
    seedProfile(s => { s.workouts = [w] })
    await render(<WorkoutDetail w={w} close={vi.fn()} />)
    expect(screen().queryByRole('heading', { name: 'Muscle split' })).toBeNull()
    expect(stats()[0]).toEqual(['Time', '—'])
  })
})

const dayWorkout = (id, name, date) => ({
  id, name, date, start: 1000, end: 61000,
  entries: [{ id: '0025', sets: [{ weight: 100, r: 5, done: true }] }],
})

describe('Calendar day taps', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 6, 1, 12))
  })
  afterEach(() => { vi.useRealTimers() })

  const renderCalendar = async (workouts, close) => {
    seedProfile(s => { s.workouts = workouts })
    await render(<Calendar start="2026-06-01" close={close} />)
  }

  it('asks what was trained on a past day with no workout', async () => {
    const close = vi.fn()
    await renderCalendar([], close)
    fireEvent.click(screen().getByRole('button', { name: '10' }))
    expect(close).toHaveBeenCalledTimes(1)
    const sheet = useUI.getState().sheets.at(-1)
    expect(useUI.getState().sheets).toHaveLength(1)
    await render(sheet.render(vi.fn()))
    expect(screen().getByRole('heading', { level: 3 }).textContent).toBe('Wed 10 Jun')
    expect(container.textContent).toContain('What did you train?')
  })

  it('opens the workout for a day with exactly one workout', async () => {
    const close = vi.fn()
    await renderCalendar([dayWorkout('w-leg', 'Leg Day', '2026-06-10')], close)
    fireEvent.click(screen().getByRole('button', { name: '10 Trained' }))
    expect(close).toHaveBeenCalledTimes(1)
    const sheet = useUI.getState().sheets.at(-1)
    expect(useUI.getState().sheets).toHaveLength(1)
    await render(sheet.render(vi.fn()))
    expect(screen().getByRole('heading', { level: 1 }).textContent).toBe('Leg Day')
    expect(screen().getByText('100 kg × 5')).toBeTruthy()
  })

  it('lists the day workouts for a day with two workouts, then opens the tapped one', async () => {
    const close = vi.fn()
    await renderCalendar([
      dayWorkout('w-leg', 'Leg Day', '2026-06-10'),
      dayWorkout('w-push', 'Push Day', '2026-06-10'),
    ], close)
    fireEvent.click(screen().getByRole('button', { name: '10 Trained' }))
    expect(close).toHaveBeenCalledTimes(1)
    const list = useUI.getState().sheets.at(-1)
    expect(useUI.getState().sheets).toHaveLength(1)
    const closeList = vi.fn()
    await render(list.render(closeList))
    expect(screen().getByRole('heading', { level: 3 }).textContent).toBe('Wed 10 Jun')
    expect(screen().getByRole('button', { name: /Leg Day, Wed 10 Jun/ })).toBeTruthy()
    const pushRow = screen().getByRole('button', { name: /Push Day, Wed 10 Jun/ })

    fireEvent.click(pushRow)
    expect(closeList).toHaveBeenCalledTimes(1)
    expect(useUI.getState().sheets).toHaveLength(2)
    await render(useUI.getState().sheets.at(-1).render(vi.fn()))
    expect(screen().getByRole('heading', { level: 1 }).textContent).toBe('Push Day')
  })
})

const MONDAY_RUN = ['2026-05-11', '2026-05-18', '2026-05-25', '2026-06-01', '2026-06-15']
  .map((d, i) => dayWorkout(`w-run-${i}`, 'Push', d))

describe('Calendar grid, summary and streak', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 6, 1, 12))
  })
  afterEach(() => { vi.useRealTimers() })

  const renderCalendar = async (workouts, start = '2026-06-01') => {
    seedProfile(s => { s.workouts = workouts })
    await render(<Calendar start={start} close={vi.fn()} />)
  }
  const grid = () => screen().getByText('Mo').parentElement
  const timed = (id, date, minutes) => ({
    id, name: 'Push', date, start: 0, end: minutes * 60000,
    entries: [{ id: '0025', sets: [{ weight: 100, r: 5, done: true }] }],
  })

  it('lays June 2026 out as days in Monday-first weeks, each row ending in its week mark', async () => {
    await renderCalendar(MONDAY_RUN)
    const days = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String(a + i))
    const sequence = [...grid().children].map(el => {
      const label = el.getAttribute('aria-label')
      if (label?.startsWith('Week of')) return `[${label}]`
      if (el.tagName === 'BUTTON') return el.textContent.split(' ')[0]
      return el.textContent || '.'
    })
    expect(sequence).toEqual([
      'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su', '.',
      ...days(1, 7), '[Week of 1 Jun: counted]',
      ...days(8, 14), '[Week of 8 Jun: broke]',
      ...days(15, 21), '[Week of 15 Jun: counted]',
      ...days(22, 28), '[Week of 22 Jun: broke]',
      '29', '30', '.', '.', '.', '.', '.', '[Week of 29 Jun: open]',
    ])
    expect(grid().childNodes[8]).toBe(screen().getByRole('button', { name: /^1( |$)/ }))
    expect(container.textContent).toContain('TrainedPlannedRescheduled')
    expect(screen().getByText('Planned')).toBeTruthy()
    expect(screen().getByText('Rescheduled')).toBeTruthy()
    expect(screen().getByText(/Tap a yellow day to see the workout/)).toBeTruthy()
  })

  it('draws a pictogram on a counted week mark and none on the still-open week', async () => {
    await renderCalendar(MONDAY_RUN)
    expect(screen().getByRole('button', { name: 'Week of 1 Jun: counted' }).querySelector('svg')).toBeTruthy()
    expect(screen().getByRole('button', { name: 'Week of 29 Jun: open' }).querySelector('svg')).toBeNull()
  })

  it('pads February 2026 from its Sunday start to 28 days', async () => {
    await renderCalendar([], '2026-02-01')
    const dayNames = screen().getAllByRole('button')
      .map(b => b.textContent)
      .filter(t => /^\d+$/.test(t))
    expect(dayNames).toEqual(Array.from({ length: 28 }, (_, i) => String(i + 1)))
    expect([...grid().children].indexOf(screen().getByRole('button', { name: '1' }))).toBe(14)
  })

  it('says no workouts for an empty month', async () => {
    await renderCalendar([])
    expect(screen().getByText('No workouts this month')).toBeTruthy()
  })

  it('summarises one workout in the month', async () => {
    await renderCalendar([timed('w-one', '2026-06-10', 50)])
    expect(container.textContent).toContain(`1 workout, 50 min, 500\u00a0kg`)
  })

  it('summarises two workouts in the month', async () => {
    await renderCalendar([timed('w-a', '2026-06-10', 50), timed('w-b', '2026-06-11', 50)])
    expect(container.textContent).toContain(`2 workouts, 1h 40m, 1,000\u00a0kg`)
  })

  it('words a one-week current streak and a longer best streak', async () => {
    await renderCalendar([...MONDAY_RUN, dayWorkout('w-now', 'Push', '2026-06-29')])
    expect(screen().getByText('Streak').parentElement.textContent).toBe('Streak1 week')
    expect(screen().getByText('Best streak').parentElement.textContent).toBe('Best streak4 weeks')
  })

  it('words a one-week best streak', async () => {
    await renderCalendar([dayWorkout('w-solo', 'Push', '2026-06-29')])
    expect(screen().getByText('Best streak').parentElement.textContent).toBe('Best streak1 week')
  })

  it('words a broken current streak in the plural', async () => {
    await renderCalendar([dayWorkout('w-old-one', 'Push', '2026-05-11')])
    expect(screen().getByText('Streak').parentElement.textContent).toBe('Streak0 weeks')
  })

  it('steps to the next month, over the year boundary', async () => {
    await renderCalendar([])
    const heading = () => screen().getByRole('heading', { level: 3 }).textContent
    fireEvent.click(screen().getByRole('button', { name: 'Next month' }))
    expect(heading()).toBe('July 2026')
    for (let i = 0; i < 5; i++) fireEvent.click(screen().getByRole('button', { name: 'Next month' }))
    expect(heading()).toBe('December 2026')
    fireEvent.click(screen().getByRole('button', { name: 'Next month' }))
    expect(heading()).toBe('January 2027')
  })
})

describe('RecapSheet records', () => {
  const timed = (id, date, kg, r, start = 1000) => ({
    id, name: 'Push', date, start, end: start + 45 * 60000,
    entries: [{ id: '0025', sets: [{ weight: kg, r, done: true }] }],
  })
  const loadOnly = [timed('w-jan', '2026-01-15', 100, 5), timed('w-feb', '2026-02-15', 110, 5, 2000)]
  const renderRecap = async workouts => {
    seedProfile(s => { s.workouts = workouts })
    await render(<RecapSheet start="2026-02-01" close={vi.fn()} />)
  }
  const recordHeadings = () => screen().queryAllByRole('heading', { level: 4 }).map(h => h.textContent)

  it('opens its sheet on the viewed month', async () => {
    seedProfile(s => { s.workouts = loadOnly })
    recapSheet('2026-02-01')
    const sheet = useUI.getState().sheets.at(-1)
    expect(sheet).toBeTruthy()
    await render(sheet.render(vi.fn()))
    expect(screen().getByRole('heading', { level: 3 }).textContent).toBe('February 2026')
    expect(screen().getByText('Workouts')).toBeTruthy()
  })

  it('lists load Records and no estimated 1RM section when only a load record was set', async () => {
    await renderRecap(loadOnly)
    expect(recordHeadings()).toEqual(['Records'])
    expect(container.textContent).toContain('Barbell bench press')
    expect(container.textContent).not.toContain('No workouts in February 2026')
    expect(container.textContent).not.toContain('No records this month')
  })

  it('lists estimated 1RM records with their set and long date when only an estimated record was set', async () => {
    await renderRecap([timed('w-jan', '2026-01-10', 100, 3), timed('w-feb', '2026-02-10', 90, 10, 2000)])
    expect(recordHeadings()).toEqual(['Estimated 1RM records'])
    expect(screen().getByText(/bench press/)).toBeTruthy()
    expect(container.textContent).toContain(`120\u00a0kg · 90 × 10`)
    expect(container.textContent).toContain('Tue 10 Feb')
    expect(container.textContent).not.toContain('No records this month')
  })

  it('says no records this month when a month with workouts set none', async () => {
    await renderRecap([timed('w-jan', '2026-01-15', 100, 5), timed('w-feb', '2026-02-15', 100, 5, 2000)])
    expect(recordHeadings()).toEqual([])
    expect(screen().getByText('No records this month')).toBeTruthy()
    expect(container.textContent).not.toContain('No workouts in February 2026')
  })

  it('says no workouts in the month instead of no records when the month is empty', async () => {
    await renderRecap([timed('w-jan', '2026-01-15', 100, 5)])
    expect(recordHeadings()).toEqual([])
    expect(screen().getByText('No workouts in February 2026')).toBeTruthy()
    expect(container.textContent).not.toContain('No records this month')
    expect(container.textContent).toContain('Time trained—')
  })

  it('steps to the next month', async () => {
    seedProfile(s => { s.workouts = loadOnly })
    await render(<RecapSheet start="2026-01-01" close={vi.fn()} />)
    fireEvent.click(screen().getByRole('button', { name: 'Next month' }))
    expect(screen().getByRole('heading', { level: 3 }).textContent).toContain('February 2026')
  })

  it('opens the month named by the key west of UTC', async () => {
    const originalTz = process.env.TZ
    process.env.TZ = 'America/New_York'
    try {
      seedProfile(s => { s.workouts = loadOnly })
      await render(<RecapSheet start="2026-02-01" close={vi.fn()} />)
      expect(screen().getByRole('heading', { level: 3 }).textContent).toBe('February 2026')
    } finally {
      if (originalTz === undefined) delete process.env.TZ
      else process.env.TZ = originalTz
    }
  })

  it('opens the calendar sheet on the month named', async () => {
    seedProfile(s => { s.workouts = loadOnly })
    calendarSheet('2026-06-01')
    const sheet = useUI.getState().sheets.at(-1)
    expect(sheet).toBeTruthy()
    await render(sheet.render(vi.fn()))
    expect(screen().getByRole('heading', { level: 3 }).textContent).toBe('June 2026')
    expect(screen().getByText('Mo')).toBeTruthy()
  })
})

describe('WorkoutRow', () => {
  const rowWorkout = routineId => ({
    id: 'w-row', name: 'Push Day', date: '2026-03-01', start: 0, end: 3600000, routineId,
    entries: [{ id: '0025', sets: [{ weight: 100, r: 5, done: true }, { weight: 100, r: 5, done: true }] }],
  })
  const loadRow = async (w, onClick) => {
    seedProfile(s => {
      s.workouts = [w]
      s.routines = [{ id: 'r-flame', name: 'Hot', icon: 'flame', ex: [] }]
    })
    await render(<WorkoutRow data={workoutRowData(useStore.getState().S, w)} onClick={onClick} />)
    return screen().getByRole('button', { name: /Push Day/ })
  }
  const keyDown = async (el, key) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    await act(async () => { el.dispatchEvent(event) })
    return event
  }

  it('shows the routine pictogram, and the default pictogram for a routine that is gone', async () => {
    const flameRow = await loadRow(rowWorkout('r-flame'), vi.fn())
    expect(within(flameRow).getByLabelText('Flame').getAttribute('aria-hidden')).toBe('false')

    const goneRow = await loadRow(rowWorkout('r-gone'), vi.fn())
    expect(within(goneRow).getByLabelText('Figure strength').getAttribute('aria-hidden')).toBe('false')
  })

  it('opens on Enter and Space, leaves other keys alone, and stamps the long date in its subheading', async () => {
    const onClick = vi.fn()
    const row = await loadRow(rowWorkout('r-flame'), onClick)
    expect(row.textContent).toContain('Sun 1 Mar · 1h 0m · 2 sets')

    const enter = await keyDown(row, 'Enter')
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(enter.defaultPrevented).toBe(true)

    onClick.mockClear()
    const space = await keyDown(row, ' ')
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(space.defaultPrevented).toBe(true)

    onClick.mockClear()
    const other = await keyDown(row, 'a')
    expect(onClick).not.toHaveBeenCalled()
    expect(other.defaultPrevented).toBe(false)
  })

  it('does nothing on Enter when it has no tap handler', async () => {
    const errors = vi.spyOn(console, 'error')
    const w = rowWorkout('r-flame')
    seedProfile(s => { s.workouts = [w] })
    await render(<WorkoutRow data={workoutRowData(useStore.getState().S, w)} />)
    const row = screen().getByRole('button', { name: /Push Day/ })
    await keyDown(row, 'Enter')
    expect(errors.mock.calls.flat().join(' ')).not.toContain('is not a function')
    expect(row.textContent).toContain('Push Day')
  })
})
