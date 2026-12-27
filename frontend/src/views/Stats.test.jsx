// @vitest-environment happy-dom
import { act, useEffect } from 'react'
import { render, screen, within, fireEvent, cleanup } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import Stats from './Stats.tsx'
import Modals from '../components/Modals.tsx'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { DEF } from '../lib/profile/index.ts'
import { isoOf } from '../lib/dates.ts'


const DAY = 86400000
const NOW = new Date(2026, 0, 22, 12).getTime()
const BENCH = '0025'

const dayIso = ago => isoOf(new Date(NOW - ago * DAY))
const set = (extra = {}) => ({ done: true, weight: 80, r: 8, unit: 'kg', ...extra })
const workout = (id, ago, entries, extra = {}) =>
  ({ id, date: dayIso(ago), start: NOW - ago * DAY, unit: 'kg', name: 'Push', entries, ...extra })
const entry = (id, sets) => ({ id, sets })

function profile(patch = {}) {
  return { ...JSON.parse(JSON.stringify(DEF)), unit: 'kg', body: 'male', ...patch }
}

const where = { path: '' }
let goBack = () => {}
function Where() {
  const nav = useNavigate()
  useEffect(() => { goBack = () => { void nav(-1) } }, [nav])
  const { pathname } = useLocation()
  useEffect(() => { where.path = pathname }, [pathname])
  return null
}

async function mount(patch, tab = '') {
  useStore.getState().replaceState(profile(patch))
  await act(async () => { render(<MemoryRouter initialEntries={['/stats' + (tab && '?tab=' + tab)]}><Stats /><Where /><Modals /></MemoryRouter>) })
}

const openPart = (patch, part) => mount(patch, 'lifts&show=' + part)

const click = async el => { await act(async () => { fireEvent.click(el) }) }
const button = (name, scope = screen) => scope.getByRole('button', { name })
const section = name => within(screen.getByRole('heading', { name }).closest('section'))
const closeSheets = () => act(async () => { useUI.setState({ sheets: [] }) })
const chart = (scope = screen) => scope.getByRole('slider', { name: /^Chart of/ }).getAttribute('aria-label')
const radio = (name, scope = screen) => scope.getByRole('radio', { name })
const openDialog = name => screen.getByRole('dialog', { name })

beforeAll(async () => {
  await import('../lib/body-paths.js')
})

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  useUI.setState({ sheets: [], lift: null, progress: useUI.getInitialState().progress })
})

afterEach(() => {
  cleanup()
  useUI.setState({ sheets: [] })
  vi.useRealTimers()
})

const benchHistory = () => [
  workout('w1', 10, [entry(BENCH, [set({ weight: 70, r: 8, rir: 3 }), set({ weight: 75, r: 8, rir: 2 })])]),
  workout('w2', 3, [entry(BENCH, [set({ weight: 80, r: 8, rir: 1 }), set({ weight: 60, r: 10, rir: 3 })])]),
]

const RUN = { id: 'run', name: 'Run', bodyPart: 'cardio', tg: 'cardio', sm: [], mode: 'cardio' }
const HOLD = { id: 'hold', name: 'Hold', bodyPart: 'waist', tg: 'abs', sm: [], mode: 'time' }
const ALL_MUSCLES = ['0032', '0558', '1160', '0012', '0977', '1712', '0050', '1396']
const allMuscles = () => [workout('wall', 2, ALL_MUSCLES.map(id => entry(id, [set({ weight: 50, rir: 1 })])))]

const push = { id: 'push', name: 'Push', ex: [{ id: BENCH, sets: 4 }] }
const plannedWeek = () => ({ routines: [push], week: { 0: 'push', 1: 'push', 2: 'push', 3: 'push', 4: 'push', 5: 'push', 6: 'push' } })
const aWorkout = () => [workout('w', 0, [entry(BENCH, [set(), set(), set()])])]

const muscle = name => screen.getByRole('button', { name: new RegExp('^' + name + ',') })
const readingOf = name => muscle(name).getAttribute('aria-label')
const listLines = () => within(screen.getByRole('region', { name: 'Muscles' })).getAllByRole('button')
const nameOn = line => line.firstChild.firstChild.textContent
const lineOf = name => listLines().find(line => nameOn(line) === name)
const showKey = () => button(/^(\S+ sets? |Sets |Hard sets |Fatigue |Strength |(Ready|Recovering|Fatigued) now|Not trained |.* (strength kept|sets this week)$)/)
const bigNumber = text => screen.getAllByText(text)[0].parentElement.textContent
const openShow = async () => { await click(showKey()); return within(openDialog('Show')) }
const showView = async name => { await click(button(new RegExp('^' + name), await openShow())) }
const showHard = async () => { await click((await openShow()).getByRole('switch', { name: 'Hard sets only' })) }
const muscles = (patch, more = '') => mount(patch, 'muscles' + more)

describe('Progress tabs', () => {
  it('opens on Lifts and moves between the three pages', async () => {
    await mount({ workouts: benchHistory(), bodyweight: [{ date: dayIso(1), weight: 80.5 }] })
    const tabs = within(screen.getByRole('navigation', { name: 'Progress' }))
    const current = () => tabs.getAllByRole('button').filter(b => b.getAttribute('aria-current') === 'page').map(b => b.textContent)
    expect(tabs.getAllByRole('button').map(b => b.textContent)).toEqual(['Lifts', 'Body weight', 'Muscles'])
    expect(current()).toEqual(['Lifts'])
    await click(tabs.getByRole('button', { name: 'Body weight' }))
    expect(current()).toEqual(['Body weight'])
    expect(button('Log weight')).toBeTruthy()
    await click(tabs.getByRole('button', { name: 'Muscles' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Muscles' })).toBeTruthy()
    await click(tabs.getByRole('button', { name: 'Lifts' }))
    expect(screen.getByRole('heading', { level: 1, name: /bench press/ })).toBeTruthy()
  })
})

describe('Progress choices', () => {
  it('keeps the muscle view and the weight period after leaving Progress', async () => {
    const patch = { workouts: benchHistory(), bodyweight: [{ date: dayIso(200), weight: 82 }, { date: dayIso(1), weight: 80.5 }] }
    await muscles(patch)
    await showView('Fatigue')
    cleanup()
    await mount(patch, 'weight')
    expect(screen.queryByText('−1.5 kg')).toBeNull()
    await click(button(/^3 months/))
    await click(button('1 year'))
    cleanup()
    await mount(patch, 'weight')
    expect(screen.getByText('−1.5 kg')).toBeTruthy()
    cleanup()
    await muscles(patch)
    expect(screen.getByText('Fatigue now')).toBeTruthy()
  })
})

describe('Your training', () => {
  it('opens History from the Workouts row', async () => {
    await openPart({ workouts: [workout('w1', 1, [entry(BENCH, [set()])])] }, 'training')
    await click(button(/^Workouts/))
    expect(where.path).toBe('/history')
  })

  it('opens the month recap and the calendar from their rows', async () => {
    await openPart({ workouts: [workout('w1', 1, [entry(BENCH, [set()])])] }, 'training')
    for (const row of [/^This month/, /^Weeks trained/, /^Streak now/, /^Best streak/]) {
      await click(button(row))
      expect(openDialog('January 2026')).toBeTruthy()
      await closeSheets()
    }
  })

  it('reads a single week as 1 week for both streaks', async () => {
    await openPart({ workouts: [workout('w', 0, [entry(BENCH, [set()])])] }, 'training')
    expect(button(/^Streak now/).textContent).toBe('Streak nowweek1')
    expect(button(/^Best streak/).textContent).toBe('Best streakweek1')
  })

  it('opens the workout from a day with one workout, and the calendar from a day with several', async () => {
    await openPart({ workouts: [
      workout('solo', 3, [entry(BENCH, [set()])], { name: 'Solo day' }),
      workout('a', 9, [entry(BENCH, [set()])], { name: 'Morning lift' }),
      workout('b', 9, [entry(BENCH, [set()])], { name: 'Evening lift' }),
    ] }, 'training')
    const heatmap = section('Your training')

    await click(heatmap.getByRole('button', { name: new RegExp('^' + dayIso(3)) }))
    expect(openDialog('Solo day')).toBeTruthy()
    await closeSheets()
    await click(heatmap.getByRole('button', { name: new RegExp('^' + dayIso(9)) }))
    expect(openDialog('January 2026')).toBeTruthy()
  })

  it('opens the workout from a day with Enter or Space, and not from another key', async () => {
    await openPart({ workouts: [workout('solo', 3, [entry(BENCH, [set()])], { name: 'Solo day' })] }, 'training')
    const heatmap = section('Your training')
    const day = () => heatmap.getByRole('button', { name: new RegExp('^' + dayIso(3)) })

    expect(fireEvent.keyDown(day(), { key: 'a' })).toBe(true)
    expect(screen.queryByRole('dialog')).toBeNull()
    for (const key of ['Enter', ' ']) {
      let accepted
      await act(async () => { accepted = fireEvent.keyDown(day(), { key }) })
      expect(accepted, 'the key press is claimed, so the page does not scroll').toBe(false)
      expect(openDialog('Solo day')).toBeTruthy()
      await closeSheets()
    }
  })

  it('says where progress will show before the first workout', async () => {
    await mount({ workouts: [] })
    expect(screen.getByText('Finish your first workout to see progress curves here.')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Last workouts' })).toBeNull()
  })
})

describe('All training', () => {
  const page = () => screen.getByRole('heading', { level: 1 }).textContent
  const rated = { sex: 'male', effort: 'rir', bodyweight: [{ date: dayIso(2), weight: 80 }] }
  const twoLifts = () => [...ratedWeeks(), workout('w3', 1, [entry('0043', [set({ weight: 100, rir: 2 })])])]
  const rows = () => section('All training').getAllByRole('button').map(b => b.textContent)

  it('sums up each part of training in one row', async () => {
    await mount({ ...rated, workouts: twoLifts() })
    expect(rows()).toEqual(['Other lifts1', 'Strength levelslifts rated2', 'Effortaverage RIR2.2', 'Your trainingweeks in a row2'])
  })

  it('says what strength levels still need', async () => {
    await mount({ workouts: aWorkout() })
    expect(rows()).toEqual(['Strength levelsSet your sex', 'Your trainingweek in a row1'])
    cleanup()
    await mount({ sex: 'male', workouts: aWorkout() })
    expect(rows()[0]).toBe('Strength levelsLog a weigh-in')
  })

  it.each([['Other lifts', /^Barbell/], ['Strength levels', /^Bench press/], ['Effort', /^average effort/], ['Your training', /^Workouts/]])('opens %s, and returns with Close and with Back', async (name, inside) => {
    await mount({ ...rated, workouts: twoLifts() })
    const lift = page()
    for (const leave of [() => click(button('Close')), () => act(async () => { goBack() })]) {
      await click(button(new RegExp('^' + name)))
      expect(page()).toBe(name)
      expect(screen.getAllByText(inside).length).toBeGreaterThan(0)
      expect(screen.queryByRole('heading', { name: 'Last workouts' })).toBeNull()
      await leave()
      expect(page()).toBe(lift)
    }
  })

  it('returns to where the page was scrolled', async () => {
    const scroll = vi.spyOn(window, 'scrollTo')
    await mount({ workouts: aWorkout() })
    const scrolled = vi.spyOn(window, 'scrollY', 'get').mockReturnValue(500)
    await click(button(/^Your training/))
    expect(scroll).toHaveBeenLastCalledWith(0, 0)
    await click(button('Close'))
    expect(scroll).toHaveBeenLastCalledWith(0, 500)
    scrolled.mockRestore()
    scroll.mockRestore()
  })

  it('lands at the top of a lift picked under Other lifts', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    await mount({ workouts: twoLifts() })
    const scrolled = vi.spyOn(window, 'scrollY', 'get').mockReturnValue(500)
    try {
      const lift = page()
      await click(button(/^Other lifts/))
      await click(section('Other lifts').getAllByRole('button', { name: /^Barbell/ })[0])
      expect(page()).not.toBe(lift)
      expect(scroll).toHaveBeenLastCalledWith(0, 0)
    } finally {
      scrolled.mockRestore()
      scroll.mockRestore()
    }
  })

  it('closes a part opened from its address', async () => {
    await openPart({ workouts: aWorkout() }, 'training')
    await click(button('Close'))
    expect(page()).toBe('barbell bench press')
  })
})

const metricKey = () => screen.queryAllByRole('button', { name: /^(Top set|Est\. 1RM|Volume|Effort)/ }).find(b => b.getAttribute('aria-haspopup') === 'dialog') ?? null
const pickMetric = async name => { await click(metricKey()); await click(button(new RegExp('^' + name), within(openDialog('Show')))) }
const pickLift = async name => { await click(screen.getByRole('heading', { level: 1 }).querySelector('button')); await click(button(name, within(openDialog('Lifts')))) }
const sessions = () => section('Last workouts')
const note = text => screen.queryByText(text)

describe('A lift over time', () => {
  it('shows the latest top set, the gain, the best and each logged session with its date', async () => {
    await mount({ workouts: benchHistory() })
    expect(bigNumber('80')).toBe('80kg')
    expect(screen.getByText('+5 kg')).toBeTruthy()
    expect(sessions().getByText(/^Best 80\skg\.$/)).toBeTruthy()
    const rows = ['19 Jan', '12 Jan'].map(day => sessions().getByText(day).parentElement.textContent)
    expect(rows).toEqual([expect.stringMatching(/^19 Jan80×8 \(RIR 1\), 60×10/), expect.stringMatching(/^12 Jan70×8 \(RIR 3\), 75×8/)])
  })

  it('says equal sets once, with the effort of each set below', async () => {
    const day = (id, ago, ...rirs) => workout(id, ago, [entry(BENCH, rirs.map(rir => set({ weight: 80, r: 8, rir })))])
    await mount({ workouts: [day('w1', 10, 2, 2), day('w2', 3, 3, null, 1)] })
    const row = text => sessions().getByText(text).parentElement.textContent
    expect(row('19 Jan')).toBe('19 Jan80 kg, 3 × 8RIR 3, —, 1')
    expect(row('12 Jan')).toBe('12 Jan80 kg, 2 × 8RIR 2')
  })

  it('switches to estimated 1RM and explains where the estimate comes from', async () => {
    await mount({ workouts: benchHistory() })
    await pickMetric('Est. 1RM')
    expect(note(/Best estimate from 80 kg × 8 on Mon 19 Jan\. This is an estimate, not a tested max\.$/)).toBeTruthy()
    await pickMetric('Top set')
    expect(note(/an estimate, not a tested max/)).toBeNull()
  })

  it('charts effort per workout when Effort is chosen, and hides the weight headline', async () => {
    await mount({ effort: 'rir', workouts: [...benchHistory(), workout('w3', 1, [entry(BENCH, [set({ weight: 82, rir: 1 })])])] })
    expect(note(/A fuller dot means a harder set/)).toBeTruthy()
    expect(note('Average effort per workout.')).toBeNull()
    await pickMetric('Effort')
    expect(note('Average effort per workout.')).toBeTruthy()
    expect(sessions().queryByText(/^Best /)).toBeNull()
    expect(note(/A fuller dot/)).toBeNull()
    expect(screen.getAllByRole('slider', { name: /^Chart of 3 readings, latest 1\sRIR$/ }).length).toBeGreaterThan(0)
    await pickMetric('Est. 1RM')
    expect(note('Average effort per workout.')).toBeNull()
  })

  it('offers only Top set and Est. 1RM when effort is rated too rarely to draw', async () => {
    await mount({ workouts: [workout('w', 3, [entry(BENCH, [set({ weight: 80 })])])] })
    await click(metricKey())
    expect(within(openDialog('Show')).getAllByRole('button').map(b => b.textContent)).toEqual(['Top set', 'Est. 1RM'])
  })

  it('reads a lift\'s strength level', async () => {
    await mount({ sex: 'male', bodyweight: [{ date: dayIso(2), weight: 80 }], workouts: [workout('w', 3, [entry(BENCH, [set({ weight: 80, r: 5 })])])] })
    expect(sessions().getByText(/^Strength/).parentElement.textContent).toMatch(/Strength Intermediate · Next: Advanced at 120/)
  })

  it('switches to another lift from its name and from Other lifts', async () => {
    await mount({ customEx: [RUN], workouts: [
      workout('b', 3, [entry(BENCH, [set({ weight: 80 })])]),
      workout('r', 5, [entry('run', [{ done: true, min: 20, speed: 9 }])]),
    ] })
    await pickLift(/^Run/)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Run')
    expect(bigNumber('9')).toBe('9km/h')
    expect(sessions().getByText('20 min @ 9 km/h')).toBeTruthy()
    await click(button(/^Other lifts/))
    await click(button(/^Barbell bench press/))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('barbell bench press')
  })

  it('reads a timed exercise as its longest hold, in seconds, with no metric choice', async () => {
    await mount({ customEx: [HOLD], workouts: [workout('h', 3, [entry('hold', [{ done: true, sec: 60 }])])] })
    expect(bigNumber('60')).toBe('60s')
    expect(sessions().getByText(/^Longest hold 60\ss\.$/)).toBeTruthy()
    expect(metricKey()).toBeNull()
    expect(sessions().queryByText(/^Strength/)).toBeNull()
  })

  it('reads a lift done without added weight by its reps', async () => {
    await mount({ workouts: [workout('y', 9, [entry(BENCH, [set({ weight: 0, r: 8 })])]), workout('z', 3, [entry(BENCH, [set({ weight: 0, r: 11 })])])] })
    expect(bigNumber('11')).toBe('11reps')
    expect(screen.getByText('+3 reps')).toBeTruthy()
    cleanup()
    await mount({ workouts: [workout('y', 9, [entry(BENCH, [set({ weight: 0, r: 10 })])]), workout('z', 3, [entry(BENCH, [set({ weight: 0, r: 11 })])])] })
    expect(screen.getByText('+1 rep')).toBeTruthy()
    expect(sessions().getByText(/^Best 11\sreps\.$/)).toBeTruthy()
  })

  it('opens the workout behind a row of Last workouts', async () => {
    await mount({ workouts: benchHistory() })
    await click(sessions().getAllByRole('button')[0])
    expect(openDialog('Push')).toBeTruthy()
  })

  it('keeps the lift picked while other pages are open', async () => {
    const both = { workouts: [workout('b', 3, [entry(BENCH, [set()]), entry('0043', [set({ weight: 100 })])])] }
    await mount(both)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('barbell bench press')
    await pickLift(/^Barbell full squat/)
    cleanup()
    await mount(both)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('barbell full squat')
  })

  it.each([
    ['it was lifted for reps before', [workout('r', 5, [entry('hold', [set({ weight: 90 })])]), workout('h', 3, [entry('hold', [{ done: true, sec: 60 }])])]],
    ['the hold was weighted', [workout('h', 3, [entry('hold', [{ done: true, sec: 60, weight: 10, unit: 'kg' }])])]],
  ])('calls no hold Best when %s', async (_, workouts) => {
    await mount({ customEx: [HOLD], workouts })
    expect(sessions().getByText(/^Longest hold 60\ss/)).toBeTruthy()
    expect(sessions().queryByText(/^Best/)).toBeNull()
  })

  it('headlines the Training log\'s Best over a reps chart, even from a heavier hold', async () => {
    await mount({ customEx: [HOLD], workouts: [
      workout('h', 5, [entry('hold', [{ done: true, sec: 30, weight: 100, unit: 'kg' }])]),
      workout('r', 3, [entry('hold', [set({ weight: 90 })])]),
    ] })
    expect(sessions().getByText(/^Best 100\skg\.$/)).toBeTruthy()
  })

  it('shows Top set for a lift without an estimate and returns to Est. 1RM on one with it', async () => {
    await mount({ customEx: [RUN], workouts: [workout('b', 3, [entry(BENCH, [set()])]), workout('r', 5, [entry('run', [{ done: true, min: 20, speed: 9 }])])] })
    await pickMetric('Est. 1RM')
    await pickLift(/^Run/)
    expect(note(/an estimate, not a tested max/)).toBeNull()
    await pickLift(/^barbell bench press/i)
    expect(note(/an estimate, not a tested max/)).toBeTruthy()
  })

  it('falls back to the first lift when the chosen one is no longer logged', async () => {
    const bench = workout('b', 3, [entry(BENCH, [set()])])
    await mount({ customEx: [RUN], workouts: [bench, workout('r', 5, [entry('run', [{ done: true, min: 20, speed: 9 }])])] })
    await pickLift(/^Run/)
    await act(async () => { useStore.getState().replaceState(profile({ customEx: [RUN], workouts: [bench] })) })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('barbell bench press')
  })

  it('lists a lift with nothing to chart by its name alone', async () => {
    await mount({ workouts: [workout('z', 3, [entry(BENCH, [set({ weight: 0, r: 0 })])])] })
    await click(screen.getByRole('heading', { level: 1 }).querySelector('button'))
    expect(within(openDialog('Lifts')).getByRole('button', { name: /^barbell bench press( Chosen)?$/i })).toBeTruthy()
  })

  it('adds the effort of a Top set reading to its chart tooltip', async () => {
    await mount({ effort: 'rir', workouts: benchHistory() })
    fireEvent.mouseMove(screen.getAllByRole('slider', { name: /^Chart of/ })[0], { clientX: 1000 })
    expect(screen.getByText(/80 kg · RIR 2$/)).toBeTruthy()
  })
})

describe('Muscles by sets', () => {
  it('selects a muscle from the map, lists what trained it, and clears the selection', async () => {
    await muscles({ workouts: benchHistory() })
    await click(muscle('Chest'))
    expect(screen.getByRole('heading', { level: 1, name: 'Chest' })).toBeTruthy()
    expect(showKey().textContent).toMatch(/^4 sets in 1 month/)
    expect(screen.getByText('Barbell bench press').parentElement.textContent).toBe('Barbell bench press4')
    await click(muscle('Chest'))
    expect(screen.getByRole('heading', { level: 1, name: 'Muscles' })).toBeTruthy()
    await click(muscle('Chest'))
    await click(button('Show all muscles'))
    expect(screen.getByRole('heading', { level: 1, name: 'Muscles' })).toBeTruthy()
  })

  it('returns to the place in the list when a muscle closes', async () => {
    await muscles({ workouts: benchHistory() })
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const scrolled = vi.spyOn(window, 'scrollY', 'get').mockReturnValue(500)
    try {
      await click(lineOf('Chest'))
      expect(scroll).toHaveBeenLastCalledWith(0, 0)
      await click(button('Show all muscles'))
      expect(scroll).toHaveBeenLastCalledWith(0, 500)
    } finally {
      scroll.mockRestore()
      scrolled.mockRestore()
    }
  })

  it('goes to the top when another muscle is picked while one is open', async () => {
    await muscles({ workouts: benchHistory() })
    await click(lineOf('Chest'))
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    try {
      await click(muscle('Triceps'))
      expect(screen.getByRole('heading', { level: 1, name: 'Triceps' })).toBeTruthy()
      expect(scroll).toHaveBeenLastCalledWith(0, 0)
    } finally {
      scroll.mockRestore()
    }
  })

  it('lists every muscle, the most trained first, and selects one from the list', async () => {
    await muscles({ workouts: benchHistory() })
    expect(listLines()[0].textContent).toBe('Chest4')
    expect(new Set(listLines().map(l => l.textContent)).size).toBe(listLines().length)
    expect(lineOf('Calves').textContent).toBe('Calves0')
    expect(lineOf('Calves').tagName).toBe('BUTTON')
    await click(lineOf('Calves'))
    expect(screen.getByRole('heading', { level: 1, name: 'Calves' })).toBeTruthy()
    expect(screen.getByText('Not trained yet')).toBeTruthy()
    expect(screen.getByText('Nothing trained this muscle in this period.')).toBeTruthy()
  })

  it('words one set of a muscle in the singular', async () => {
    await muscles({ workouts: [workout('w', 1, [entry(BENCH, [set()])])] })
    await click(muscle('Chest'))
    expect(screen.getByText('1 set')).toBeTruthy()
  })

  it('counts only the window chosen, and says how many muscles it missed', async () => {
    await muscles({ workouts: [benchHistory()[0]] })
    expect(lineOf('Chest').textContent).toBe('Chest2')
    for (const [name, title, sets] of [['Week', 'Sets this week', '0'], ['3 months', 'Sets in 3 months', '2'], ['All time', 'Sets in all time', '2'], ['1 month', 'Sets in 1 month', '2']]) {
      await click(button(name, await openShow()))
      expect(screen.getByText(title)).toBeTruthy()
      expect(lineOf('Chest').textContent).toBe('Chest' + sets)
      expect(button(name, await openShow()).getAttribute('aria-pressed')).toBe('true')
      await closeSheets()
    }
    expect(screen.getByText(/^\d+ not trained$/)).toBeTruthy()
  })

  it('keeps the selected muscle when the window changes, with that window\'s sets', async () => {
    await muscles({ workouts: benchHistory() })
    await click(muscle('Chest'))
    await click(button('Week', await openShow()))
    expect(screen.getByRole('heading', { level: 1, name: 'Chest' })).toBeTruthy()
    expect(showKey().textContent).toMatch(/^2 sets this week/)
  })

  it('switches between all sets and hard sets', async () => {
    await muscles({ effort: 'rir', workouts: [...benchHistory(), workout('easy', 2, [entry(BENCH, [set({ rir: 6 })])])] })
    expect(lineOf('Chest').textContent).toBe('Chest5')
    await showHard()
    expect(screen.getByText('Hard sets in 1 month')).toBeTruthy()
    expect(lineOf('Chest').textContent).toBe('Chest4')
    expect(readingOf('Calves')).toBe('Calves, no hard sets')
    await showHard()
    expect(screen.getByText('Sets in 1 month')).toBeTruthy()
    expect(readingOf('Calves')).toBe('Calves, not trained')
  })

  it('offers no hard sets choice until a set is rated', async () => {
    await muscles({ workouts: [workout('w', 1, [entry(BENCH, [set()])])] })
    expect((await openShow()).queryByRole('switch')).toBeNull()
  })

  it('says every muscle was trained once none were missed', async () => {
    await muscles({ workouts: allMuscles() })
    expect(screen.getByText('All trained')).toBeTruthy()
  })

  it('reads each muscle\'s effective sets to one decimal on the map', async () => {
    await muscles({ workouts: benchHistory() })
    expect(readingOf('Chest')).toBe('Chest, 4.0 effective sets')
    expect(readingOf('Triceps')).toBe('Triceps, 1.6 effective sets')
  })

  it('keeps the map before the first workout, with nothing trained', async () => {
    await muscles({ workouts: [] })
    expect(readingOf('Chest')).toBe('Chest, not trained')
  })
})

describe('Muscles by fatigue', () => {
  const benchSets = (n, ago, extra) => [workout('w', ago, [entry(BENCH, Array.from({ length: n }, () => set(extra)))])]

  it('names a muscle just trained Fatigued, one coming back Recovering and an old one Ready', async () => {
    await muscles({ workouts: benchSets(8, 0, { weight: 100, rir: 0 }) })
    await showView('Fatigue')
    expect(readingOf('Chest')).toBe('Chest, Fatigued')
    expect(readingOf('Calves')).toBe('Calves, Ready')
    expect(listLines()[0].textContent).toBe('ChestFatigued')
    expect(screen.getByText(/^\d+ needs? rest$/)).toBeTruthy()
    cleanup()
    await muscles({ workouts: benchSets(4, 1, { weight: 60, rir: 2 }) })
    await showView('Fatigue')
    expect(readingOf('Chest')).toBe('Chest, Recovering')
    expect(screen.getByText('All rested')).toBeTruthy()
  })

  it('names how recovered a selected muscle is', async () => {
    await muscles({ workouts: benchHistory() })
    await showView('Fatigue')
    await click(muscle('Calves'))
    expect(showKey().textContent).toMatch(/^Ready now/)
  })
})

describe('One muscle', () => {
  const benchRow = () => screen.getByText('Barbell bench press').parentElement.textContent

  it('lists the sets its view counts: the window, this week, or the last day it was trained', async () => {
    await muscles({ workouts: [workout('w0', 4, [entry(BENCH, [set()])]), ...benchHistory(), workout('w3', 1, [entry(BENCH, [set()])])] })
    await click(muscle('Chest'))
    expect(benchRow()).toBe('Barbell bench press6')
    await showView('Volume')
    expect(showKey().textContent).toBe('3 sets this week')
    expect(benchRow()).toBe('Barbell bench press3')
    await showView('Fatigue')
    expect(benchRow()).toBe('Barbell bench press1')
    expect(screen.getByText('Sets from the last day you trained it.')).toBeTruthy()
  })

  it('returns to every muscle with Back, whichever muscle was opened last', async () => {
    await muscles({ workouts: benchHistory() })
    await click(muscle('Chest'))
    await click(muscle('Calves'))
    expect(screen.getByRole('heading', { level: 1, name: 'Calves' })).toBeTruthy()
    await act(async () => { goBack() })
    expect(screen.getByRole('heading', { level: 1, name: 'Muscles' })).toBeTruthy()
    expect(where.path).toBe('/stats')
  })

  it('closes a muscle opened from its address', async () => {
    await muscles({ workouts: benchHistory() }, '&muscle=chest')
    await click(button('Show all muscles'))
    expect(screen.getByRole('heading', { level: 1, name: 'Muscles' })).toBeTruthy()
  })
})

describe('Muscles by strength', () => {
  it('lists the exercises behind a selected muscle with their retained strength', async () => {
    await muscles({ workouts: benchHistory() })
    await showView('Strength kept')
    expect(readingOf('Chest')).toBe('Chest, 100%')
    await click(muscle('Chest'))
    expect(screen.getByText(/^Est\. 1RM [\d.]+ kg, Mon 19 Jan$/)).toBeTruthy()
    expect(screen.getByText('Main muscle, 100%')).toBeTruthy()
    await click(muscle('Triceps'))
    expect(screen.getByText('Helping muscle, 100%')).toBeTruthy()
    expect(screen.queryByText(/^Main muscle/)).toBeNull()
  })

  it('says a muscle with no history was not trained and has no exercises', async () => {
    await muscles({ workouts: benchHistory() })
    await showView('Strength kept')
    expect(lineOf('Calves').textContent).toBe('CalvesNot trained')
    await click(muscle('Calves'))
    expect(screen.getByText('No exercises with an estimated 1RM yet.')).toBeTruthy()
  })

  it('shows how much a detrained muscle kept, and counts those fading', async () => {
    await muscles({ workouts: [workout('old', 40, [entry(BENCH, [set({ weight: 80 })])])] })
    await showView('Strength kept')
    expect(readingOf('Chest')).toBe('Chest, 53%')
    expect(lineOf('Chest').textContent).toBe('Chest53%')
    expect(screen.getByText('3 fading')).toBeTruthy()
  })

  it('says none are fading when every trained muscle kept its strength', async () => {
    await muscles({ workouts: benchHistory() })
    await showView('Strength kept')
    expect(screen.getByText('None fading')).toBeTruthy()
  })

  it('keeps the same map shapes from Fatigue to Strength, so their colours fade across', async () => {
    await muscles({ workouts: benchHistory() })
    await showView('Fatigue')
    const chest = muscle('Chest')
    await showView('Strength kept')
    expect(muscle('Chest')).toBe(chest)
  })
})

describe('Muscles by volume', () => {
  const openVolume = async patch => { await muscles(patch); await showView('Volume') }
  const benchSets = n => [workout('w', 0, [entry(BENCH, Array.from({ length: n }, () => set()))])]

  it('reads each muscle against its range, with sets done and planned', async () => {
    await openVolume({ ...plannedWeek(), workouts: aWorkout() })
    expect(screen.getByText(/training style/)).toBeTruthy()
    expect(lineOf('Chest').textContent).toBe('ChestIn range, 10 to 20, 12 planned3')
    expect(readingOf('Chest')).toBe('Chest, 3 sets, In range, 10 to 20, 12 planned')
  })

  it('does not plan a Routine again once it was trained earlier in the week', async () => {
    const plan = { routines: [{ id: 'r', name: 'Push', icon: 'barbell', ex: [{ id: BENCH, sets: 4, reps: 8 }] }], week: { 6: 'r' } }
    await openVolume({ ...plan, workouts: [workout('w', 1, [entry(BENCH, [set()])])] })
    expect(lineOf('Chest').textContent).toContain('4 planned')
    cleanup()
    await openVolume({ ...plan, workouts: [workout('w', 1, [entry(BENCH, [set()])], { routineId: 'r' })] })
    expect(lineOf('Chest').textContent).not.toContain('planned')
  })

  it('leaves out the planned sets when no routine is scheduled', async () => {
    await openVolume({ workouts: aWorkout() })
    expect(lineOf('Chest').textContent).toBe('ChestRoom for more, 10 to 203')
  })

  it('names one set in the singular, and says when a muscle is past its range', async () => {
    await openVolume({ workouts: benchSets(1) })
    expect(readingOf('Chest')).toMatch(/^Chest, 1 set, Room for more/)
    cleanup()
    await openVolume({ workouts: benchSets(25) })
    expect(readingOf('Chest')).toMatch(/^Chest, 25 sets, More than your style aims for/)
  })

  it('lists muscles without a range last, with only a count, and no muscle twice', async () => {
    await openVolume({ workouts: aWorkout() })
    const without = listLines().map(l => l.textContent.includes('No volume range'))
    expect(without.at(-1)).toBe(true)
    expect(without.lastIndexOf(false)).toBeLessThan(without.indexOf(true))
    expect(lineOf('Forearms').textContent).toMatch(/^ForearmsNo volume range[\d.]+$/)
    expect(new Set(listLines().map(l => nameOn(l))).size).toBe(listLines().length)
  })

  it('tags a muscle whose range the lifter edited', async () => {
    await openVolume({ workouts: aWorkout(), volumeRanges: { chest: [6, 12] } })
    expect(lineOf('Chest').textContent).toBe('ChestRoom for more, 6 to 12, edited3')
    expect(listLines().filter(l => l.textContent.includes('edited'))).toHaveLength(1)
  })

  it('opens the range editor', async () => {
    await openVolume({ workouts: aWorkout() })
    await click(button('Edit ranges'))
    expect(openDialog('Volume ranges')).toBeTruthy()
  })
})

const levelsCard = () => within(screen.getByRole('heading', { name: /^Strength levels/ }).closest('section'))
const liftRow = name => levelsCard().getByRole('article', { name })

describe('Stats strength levels', () => {
  it('asks for the lifter\'s sex first and opens that choice on the spot', async () => {
    await openPart({ workouts: aWorkout() }, 'strength')

    expect(levelsCard().getByText('Set your sex to see strength levels.')).toBeTruthy()
    expect(levelsCard().queryByText('Bench press')).toBeNull()
    await click(button('Set sex', levelsCard()))
    expect(openDialog('Sex')).toBeTruthy()
  })

  it('asks for a weigh-in next and opens the weigh-in sheet', async () => {
    await openPart({ sex: 'male', workouts: aWorkout() }, 'strength')

    expect(levelsCard().getByText('Log a weigh-in to see strength levels.')).toBeTruthy()
    expect(levelsCard().queryByText('Set your sex to see strength levels.')).toBeNull()
    expect(levelsCard().queryByText('Bench press')).toBeNull()
    await click(button('Log weight', levelsCard()))
    expect(openDialog('Log body weight')).toBeTruthy()
  })

  const trainedBench = (age, over = {}) => ({ sex: 'male', bodyweight: [{ date: dayIso(age), weight: 80 }], workouts: [workout('w', age, [entry(BENCH, [set({ weight: 90, r: 5, rir: 1, ...over })])])] })
  const plain = el => el.textContent.replaceAll('\u00a0', ' ')

  it('shows the level now and the next one, each with its set', async () => {
    await openPart(trainedBench(3), 'strength')

    expect(plain(liftRow('Bench press'))).toBe('Bench pressIntermediate90 kg × 5Next levelAdvanced90 kg × 10')
    expect(levelsCard().queryByText('Set your sex to see strength levels.')).toBeNull()
    expect(levelsCard().queryByText('Log a weigh-in to see strength levels.')).toBeNull()
  })

  it('shows only the level for a lift at Elite', async () => {
    await openPart(trainedBench(3, { weight: 170, r: 1 }), 'strength')

    expect(plain(liftRow('Bench press'))).toBe('Bench pressElite170 kg × 1')
  })

  it('lists every lift, rated ones first, with nothing hidden', async () => {
    await openPart(trainedBench(3), 'strength')
    const names = levelsCard().getAllByRole('article').map(row => row.getAttribute('aria-label'))

    expect(names).toHaveLength(9)
    expect(names.slice(0, 3)).toEqual(['Bench press', 'Squat', 'Deadlift'])
    expect(plain(liftRow('Front squat'))).toBe('Front squatNot trained yet')
    expect(levelsCard().queryByRole('button', { name: 'Show more' })).toBeNull()
  })

  it('says a lift has lapsed', async () => {
    await openPart(trainedBench(100), 'strength')

    expect(liftRow('Bench press').textContent).toBe('Bench pressNot trained lately')
  })

  it('says a lift lapsed even when it never reached a level', async () => {
    await openPart(trainedBench(100, { weight: 0 }), 'strength')

    expect(liftRow('Bench press').textContent).toBe('Bench pressNot trained lately')
  })

  it('asks for a weigh-in near a lift that was trained without one', async () => {
    await openPart({ ...trainedBench(3), bodyweight: [{ date: dayIso(400), weight: 80 }] }, 'strength')

    expect(liftRow('Bench press').textContent).toBe('Bench pressNeeds a weigh-in near this lift')
  })
})

const ratedWeeks = () => [
  workout('w1', 10, [entry(BENCH, [set({ weight: 70, rir: 3 }), set({ weight: 75, rir: 2 }), set({ weight: 75, rir: 5 })])]),
  workout('w2', 3, [entry(BENCH, [set({ weight: 80, rir: 1 }), set({ weight: 60, rir: 0 }), set({ weight: 60 })])]),
]
const effortCard = () => within(screen.getByRole('region', { name: /^Effort/ }))

describe('Stats effort card', () => {
  it('is absent until a set has been rated', async () => {
    await mount({ workouts: [workout('w', 3, [entry(BENCH, [set({ rir: undefined })])])] })

    expect(screen.queryByRole('button', { name: /^Effort/ })).toBeNull()
  })

  it('summarises average effort, hard share and how many sets were rated', async () => {
    await openPart({ effort: 'rir', workouts: ratedWeeks() }, 'effort')

    expect(effortCard().getByText('average effort').parentElement.textContent).toBe('average effortRIR2.2')
    expect(effortCard().getByText('at RIR 3 or harder').nextElementSibling.textContent).toBe('80%')
    expect(effortCard().getByText('5 of 6 work sets rated')).toBeTruthy()
    expect(effortCard().getByText('RIR 0').parentElement.textContent).toContain('1 (20%)')
    expect(effortCard().getByText('RIR 4+')).toBeTruthy()
    expect(effortCard().queryByText(/Effort per set is off/)).toBeNull()
    expect(chart(effortCard())).toMatch(/^Chart of 2 readings/)
  })

  it('counts effort in RPE when the lifter rates that way, with the easy tail as a ceiling', async () => {
    await openPart({ effort: 'rpe', workouts: ratedWeeks() }, 'effort')

    expect(effortCard().getByText('average effort').parentElement.textContent).toBe('average effortRPE7.8')
    expect(effortCard().getByText('RPE ≤ 6')).toBeTruthy()
    expect(effortCard().getByText('RPE 10')).toBeTruthy()
  })

  it('tells the lifter effort rating is switched off while keeping the history', async () => {
    await openPart({ effort: 'none', workouts: ratedWeeks() }, 'effort')

    expect(effortCard().getByText(/Effort per set is off/)).toBeTruthy()
  })

  it('leaves out the weekly chart when the sets come from one week', async () => {
    await openPart({ effort: 'rir', workouts: [ratedWeeks()[1]] }, 'effort')

    expect(effortCard().queryByRole('slider', { name: /^Chart of/ })).toBeNull()
  })

  it('says so when the window holds no rated sets', async () => {
    await openPart({ effort: 'rir', workouts: [workout('old', 60, [entry(BENCH, [set({ rir: 2 })])])] }, 'effort')

    await click(radio('1 month', effortCard()))
    expect(effortCard().getByText('No rated sets in this period.')).toBeTruthy()
    await click(radio('3 months', effortCard()))
    expect(effortCard().queryByText('No rated sets in this period.')).toBeNull()
  })

  it('lets the lifter pick every effort window', async () => {
    await openPart({ effort: 'rir', workouts: ratedWeeks() }, 'effort')
    for (const name of ['1 month', '3 months', '1 year', 'All time']) {
      await click(radio(name, effortCard()))
      expect(radio(name, effortCard()).getAttribute('aria-checked')).toBe('true')
    }
  })

  it('shows dashes until enough sets are rated to average', async () => {
    await openPart({ effort: 'rir', workouts: [workout('w', 3, [entry(BENCH, [set({ rir: 2 })])])] }, 'effort')

    expect(effortCard().getByText('average effort').parentElement.textContent).toBe('average effortRIR—')
    expect(effortCard().getByText('at RIR 3 or harder').nextElementSibling.textContent).toBe('—')
  })
})

describe('Body weight', () => {
  const weights = patch => mount(patch, 'weight')
  const threeWeighIns = [{ date: dayIso(200), weight: 85 }, { date: dayIso(60), weight: 82 }, { date: dayIso(10), weight: 80 }]
  const rangeKey = () => screen.getAllByRole('button').find(b => b.getAttribute('aria-haspopup') === 'dialog')
  const pickRange = async name => { await click(rangeKey()); await click(button(new RegExp('^' + name), within(openDialog('Show')))) }

  it('shows the latest weigh-in with its day and the change since the first in the window', async () => {
    await weights({ bodyweight: threeWeighIns })
    expect(bigNumber('80')).toBe('80kg')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Monday12 Jan')
    expect(screen.getByText('−2 kg')).toBeTruthy()
  })

  it('invites a first weigh-in, with no chart and no change', async () => {
    await weights({ bodyweight: [] })
    expect(screen.getByText('No weigh-ins yet')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'No weigh-ins yet' })).toBeNull()
    expect(screen.queryByText('No data yet')).toBeNull()
    expect(screen.queryByRole('slider', { name: /^Chart of/ })).toBeNull()
    expect(button('Set a goal')).toBeTruthy()
  })

  it('opens the goal and weigh-in sheets and shows the goal weight', async () => {
    await weights({ targetW: 75, bodyweight: threeWeighIns })
    await click(button(/^Goal 75\skg$/))
    expect(openDialog('Goal weight')).toBeTruthy()
    await closeSheets()
    await click(button('Log weight'))
    expect(openDialog('Log body weight')).toBeTruthy()
  })

  it('colours the change yellow toward the goal and red away from it', async () => {
    await weights({ bodyweight: threeWeighIns, targetW: 75 })
    expect(screen.getByText('−2 kg').style.color).toBe('var(--acc)')
    cleanup()
    await weights({ bodyweight: threeWeighIns, targetW: 90 })
    expect(screen.getByText('−2 kg').style.color).toBe('var(--red-text)')
  })

  it('lists every weigh-in by month, newest first, whatever window the chart shows', async () => {
    await weights({ bodyweight: threeWeighIns })
    const months = screen.getAllByRole('heading', { level: 2 })
    expect(months.map(h => h.textContent)).toEqual(['January', 'November 2025', 'July 2025'])
    expect(months.map(h => within(h.closest('section')).getAllByRole('button').map(b => b.textContent))).toEqual([['Mon 1280 kg'], ['Sun 2382 kg'], ['Sun 685 kg']])
  })

  it('opens a weigh-in from the list to change it, and the list follows', async () => {
    await weights({ bodyweight: threeWeighIns })
    await click(button('Sun 23 82 kg'))
    const sheet = within(openDialog('Sun 23 Nov 2025'))
    await click(sheet.getByRole('button', { name: 'Increase by 0.1 kg' }))
    await click(sheet.getByRole('button', { name: 'Save' }))
    expect(button('Sun 23 82.1 kg')).toBeTruthy()
  })

  it('shows a long log a page at a time', async () => {
    await weights({ bodyweight: Array.from({ length: 130 }, (_, i) => ({ date: dayIso(129 - i), weight: 80 })) })
    const rows = () => screen.getAllByRole('button', { name: /80 kg$/ }).length
    expect(rows()).toBe(60)
    await click(button('Show more'))
    expect(rows()).toBe(120)
    await click(button('Show more'))
    expect(rows()).toBe(130)
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
  })

  it('narrows the chart to the chosen window', async () => {
    await weights({ bodyweight: threeWeighIns })
    const readings = () => chart().match(/of (\d+) readings?/)[1]
    expect(readings()).toBe('2')
    for (const [name, n] of [['1 month', '1'], ['1 year', '3'], ['All time', '3'], ['3 months', '2']]) {
      await pickRange(name)
      expect(readings()).toBe(n)
    }
  })
})
