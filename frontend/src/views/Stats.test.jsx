// @vitest-environment happy-dom
import { act } from 'react'
import { render, screen, within, fireEvent, cleanup } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import Stats from './Stats.tsx'
import Modals from '../components/Modals.tsx'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { DEF } from '../lib/profile/index.ts'
import { isoOf } from '../lib/dates.ts'

const navigate = vi.fn()
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }))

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

async function mount(patch) {
  useStore.getState().replaceState(profile(patch))
  await act(async () => { render(<><Stats /><Modals /></>) })
}

const click = async el => { await act(async () => { fireEvent.click(el) }) }
const press = async (el, key) => { await act(async () => { fireEvent.keyDown(el, { key }) }) }
const button = (name, scope = screen) => scope.getByRole('button', { name })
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
  navigate.mockClear()
  useUI.setState({ sheets: [] })
})

afterEach(() => {
  cleanup()
  useUI.setState({ sheets: [] })
  vi.useRealTimers()
})

describe('Stats header and tiles', () => {
  it('opens History from the header button and the Workouts tile', async () => {
    await mount({ workouts: [workout('w1', 1, [entry(BENCH, [set()])])] })

    await click(button('History'))
    expect(navigate).toHaveBeenLastCalledWith('/history')
    navigate.mockClear()
    await click(button(/^Workouts/))
    expect(navigate).toHaveBeenLastCalledWith('/history')
  })

  it('opens the month recap, the calendar and the weigh-in sheet from their tiles', async () => {
    await mount({ workouts: [workout('w1', 1, [entry(BENCH, [set()])])] })

    await click(button(/^This month/))
    expect(openDialog('January 2026')).toBeTruthy()
    useUI.setState({ sheets: [] })
    for (const tile of [/^Weeks trained/, /^Streak now/, /^Best streak/]) {
      await click(button(tile))
      expect(openDialog('January 2026')).toBeTruthy()
      useUI.setState({ sheets: [] })
    }
    await click(button(/^Weight 30d/))
    expect(openDialog('Log body weight')).toBeTruthy()
  })

  it('shows the 30-day weight change and the latest weigh-in, or dashes when there are none', async () => {
    await mount({ bodyweight: [{ date: dayIso(20), weight: 82 }, { date: dayIso(1), weight: 80.5 }] })

    const tile = button(/^Weight 30d/)
    expect(tile.textContent).toContain('−1.5 kg')
    expect(tile.textContent).toContain('80.5')
    cleanup()
    await mount({ bodyweight: [] })
    expect(button(/^Weight 30d/).textContent).toContain('—')
    expect(button(/^Weight 30d/).textContent).toContain('No weigh-ins')
  })

  it('colours the weight change green toward the goal and red away from it', async () => {
    const weighIns = [{ date: dayIso(20), weight: 82 }, { date: dayIso(1), weight: 80.5 }]
    await mount({ bodyweight: weighIns, targetW: 75 })
    const toward = within(button(/^Weight 30d/)).getByText(/1\.5/).style.color
    cleanup()
    await mount({ bodyweight: weighIns, targetW: 90 })
    const away = within(button(/^Weight 30d/)).getByText(/1\.5/).style.color
    expect(toward).toBe('var(--acc-text)')
    expect(away).toBe('var(--red-text)')
  })
})

const benchHistory = () => [
  workout('w1', 10, [entry(BENCH, [set({ weight: 70, r: 8, rir: 3 }), set({ weight: 75, r: 8, rir: 2 })])]),
  workout('w2', 3, [entry(BENCH, [set({ weight: 80, r: 8, rir: 1 }), set({ weight: 60, r: 10, rir: 3 })])]),
]

describe('Stats exercise progress', () => {
  it('headlines the best set weight and lists the logged sessions', async () => {
    await mount({ workouts: benchHistory() })
    const card = within(screen.getByRole('heading', { name: 'Exercise progress' }).closest('section'))

    expect(card.getByText('Best set weight per workout')).toBeTruthy()
    expect(card.getByText('80×8 (RIR 1)')).toBeTruthy()
    expect(card.getByText('Best').nextElementSibling.textContent).toBe('80 kg')
    expect(card.getByText('70×8 (RIR 3)')).toBeTruthy()
  })

  it('switches to estimated 1RM and explains where the estimate comes from', async () => {
    await mount({ workouts: benchHistory() })

    await click(radio('Est. 1RM'))
    expect(screen.getByText('Estimated 1RM per workout')).toBeTruthy()
    expect(screen.getByText('Best estimate')).toBeTruthy()
    expect(screen.queryByText('Best')).toBeNull()
    expect(screen.getByText(/Best estimate from .* kg × 8 on .* — an estimate, not a tested max\./)).toBeTruthy()
    await click(radio('Top set'))
    expect(screen.getByText('Best set weight per workout')).toBeTruthy()
    expect(screen.queryByText(/an estimate, not a tested max/)).toBeNull()
  })
})

const muscleCard = () => within(screen.getByRole('region', { name: 'Muscles' }))
const muscle = (name, scope = screen) => scope.getByRole('button', { name: new RegExp('^' + name + ',') })

describe('Stats muscle balance', () => {
  it('selects a muscle from the map, shows its sets and clears the selection', async () => {
    await mount({ workouts: benchHistory() })

    await click(muscle('Chest'))
    const status = screen.getByRole('status')
    expect(within(status).getByText('Chest')).toBeTruthy()
    expect(status.textContent).toMatch(/\d sets/)
    await click(muscle('Chest'))
    expect(screen.queryByRole('status')).toBeNull()
    await click(muscle('Chest'))
    await click(within(screen.getByRole('status')).getByRole('button', { name: 'Clear' }))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('says so when the chosen window holds no workouts', async () => {
    await mount({ workouts: [benchHistory()[0]] })

    await click(radio('Week', muscleCard()))
    expect(screen.getByText('No workouts in this period yet.')).toBeTruthy()
    await click(radio('30d', muscleCard()))
    expect(screen.queryByText('No workouts in this period yet.')).toBeNull()
  })

  it('drops the selection when the window changes', async () => {
    await mount({ workouts: benchHistory() })

    await click(muscle('Chest'))
    await click(radio('90d', muscleCard()))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('switches between all sets and hard sets, clearing the selection', async () => {
    await mount({ workouts: benchHistory() })

    expect(screen.getByText('by sets worked')).toBeTruthy()
    await click(muscle('Chest'))
    await click(button('All', muscleCard()))
    expect(screen.getByText('by hard sets')).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    await click(button('Hard', muscleCard()))
    expect(screen.getByText('by sets worked')).toBeTruthy()
  })
})

const ALL_MUSCLES = ['0032', '0558', '1160', '0012', '0977', '1712', '0050', '1396']
const allMuscles = () => [workout('wall', 2, ALL_MUSCLES.map(id => entry(id, [set({ weight: 50, rir: 1 })])))]

describe('Stats muscle balance lists', () => {
  it('shows the top five worked muscles and expands to all of them', async () => {
    await mount({ workouts: allMuscles() })

    expect(muscleCard().getAllByText(/^[\d.]+ sets$/).length).toBe(5)
    await click(button(/^Show all \(\d+\)/, muscleCard()))
    expect(muscleCard().getAllByText(/^[\d.]+ sets$/).length).toBeGreaterThan(5)
    await click(button('Show top 5', muscleCard()))
    expect(muscleCard().getAllByText(/^[\d.]+ sets$/).length).toBe(5)
  })

  it('hides the muscle rows while one is selected', async () => {
    await mount({ workouts: allMuscles() })

    await click(muscle('Chest'))
    expect(screen.queryByRole('button', { name: /^Show all/ })).toBeNull()
    expect(muscleCard().getAllByText(/^[\d.]+ sets$/).length).toBe(1)
  })

  it('words one set of a muscle in the singular, in the list and the inspector', async () => {
    await mount({ workouts: [workout('w', 1, [entry(BENCH, [set()])])] })

    expect(muscleCard().getAllByText('1 set').length).toBe(1)
    await click(muscle('Chest'))
    expect(within(screen.getByRole('status')).getByText('1 set')).toBeTruthy()
  })

  it('says every muscle got work once none were missed', async () => {
    await mount({ workouts: allMuscles() })

    expect(screen.getByText('Every muscle group got some work in this period.')).toBeTruthy()
    expect(screen.queryByText('Not trained in this period')).toBeNull()
    await click(button('All', muscleCard()))
    expect(screen.getByText('Every muscle group got at least one hard set in this period.')).toBeTruthy()
  })

  it('lists the muscles missed in the window and selects one by click, Enter or Space', async () => {
    await mount({ workouts: benchHistory() })

    expect(screen.queryByText('Every muscle group got some work in this period.')).toBeNull()
    expect(screen.getByText('Not trained in this period')).toBeTruthy()
    const chip = screen.getByRole('button', { name: 'Calves' })
    await click(chip)
    expect(within(screen.getByRole('status')).getByText('Calves')).toBeTruthy()
    await click(within(screen.getByRole('status')).getByRole('button', { name: 'Clear' }))

    await press(chip, 'Enter')
    expect(within(screen.getByRole('status')).getByText('Calves')).toBeTruthy()
    await click(within(screen.getByRole('status')).getByRole('button', { name: 'Clear' }))
    await press(chip, ' ')
    expect(within(screen.getByRole('status')).getByText('Calves')).toBeTruthy()
    await click(within(screen.getByRole('status')).getByRole('button', { name: 'Clear' }))
    await press(chip, 'a')
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe('Stats Fatigue view', () => {
  it('names how recovered a selected muscle is and clears it', async () => {
    await mount({ workouts: benchHistory() })

    await click(radio('Fatigue', muscleCard()))
    await click(muscle('Calves'))
    expect(within(screen.getByRole('status')).getByText('Ready')).toBeTruthy()
    await click(within(screen.getByRole('status')).getByRole('button', { name: 'Clear' }))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('labels a muscle that was just trained Fatigued and one trained long ago Ready', async () => {
    const heavy = [workout('w', 0, [entry(BENCH, Array.from({ length: 8 }, () => set({ weight: 100, rir: 0 })))])]
    await mount({ workouts: heavy })

    await click(radio('Fatigue', muscleCard()))
    expect(muscle('Chest').getAttribute('aria-label')).toBe('Chest, Fatigued')
    expect(muscle('Calves').getAttribute('aria-label')).toBe('Calves, Ready')
  })

  it('labels a muscle that is still coming back Recovering', async () => {
    await mount({ workouts: [workout('w', 1, [entry(BENCH, Array.from({ length: 4 }, () => set({ weight: 60, rir: 2 })))])] })

    await click(radio('Fatigue', muscleCard()))
    expect(muscle('Chest').getAttribute('aria-label')).toBe('Chest, Recovering')
  })
})

describe('Stats Strength view', () => {
  it('lists the exercises behind a selected muscle with their retained strength', async () => {
    await mount({ workouts: benchHistory() })

    await click(radio('Strength', muscleCard()))
    expect(screen.getByText('Tap a muscle to see its exercises.')).toBeTruthy()
    await click(muscle('Chest'))
    expect(screen.queryByText('Tap a muscle to see its exercises.')).toBeNull()
    expect(screen.getByText(/^Exercises · Chest$/)).toBeTruthy()
    expect(screen.getByText('Weeks since training: 0')).toBeTruthy()
    expect(screen.getByText('primary')).toBeTruthy()
    expect(screen.getByText(/^Est\. 1RM \d+(\.\d)? kg · /)).toBeTruthy()
    expect(screen.getByText('100%')).toBeTruthy()
    await click(button('Clear', muscleCard()))
    expect(screen.queryByText(/^Exercises · Chest$/)).toBeNull()
  })

  it('says a muscle with no history was not trained and has no exercises', async () => {
    await mount({ workouts: benchHistory() })

    await click(radio('Strength', muscleCard()))
    await click(muscle('Calves'))
    expect(screen.getByText('not trained')).toBeTruthy()
    expect(screen.getByText('No exercises with an estimated 1RM yet.')).toBeTruthy()
  })

  it('marks a muscle trained through a secondary role as secondary', async () => {
    await mount({ workouts: benchHistory() })

    await click(radio('Strength', muscleCard()))
    await click(muscle('Triceps'))
    expect(screen.getByText('secondary')).toBeTruthy()
  })

  it('reads out retained strength on each muscle and lists the detrained ones', async () => {
    await mount({ workouts: [workout('old', 120, [entry(BENCH, [set()])])] })

    await click(radio('90d', muscleCard()))
    await click(radio('Strength', muscleCard()))
    const label = muscle('Chest').getAttribute('aria-label')
    expect(label).toMatch(/^Chest, \d+%$/)
    expect(muscleCard().getAllByText(/^\d+%$/).length).toBeGreaterThan(0)
  })
})

const push = { id: 'push', name: 'Push', ex: [{ id: BENCH, sets: 4 }] }
const plannedWeek = () => ({ routines: [push], week: { 0: 'push', 1: 'push', 2: 'push', 3: 'push', 4: 'push', 5: 'push', 6: 'push' } })
const aWorkout = () => [workout('w', 0, [entry(BENCH, [set(), set(), set()])])]

describe('Stats Volume view', () => {
  const openVolume = async patch => {
    await mount(patch)
    await click(radio('Volume', muscleCard()))
  }

  it('reads each muscle against its range, with sets done and planned', async () => {
    await openVolume({ ...plannedWeek(), workouts: [workout('w', 0, [entry(BENCH, [set(), set(), set()])])] })

    expect(muscleCard().getByText(/training style$/)).toBeTruthy()
    expect(muscleCard().getByText('3 done, 12 planned, 10 to 20')).toBeTruthy()
    expect(muscle('Chest').getAttribute('aria-label')).toBe('Chest, 3 sets, In range')
    for (const word of ['Room for more', 'In range', 'Above range']) {
      expect(muscleCard().getByText(word)).toBeTruthy()
    }
  })

  it('leaves out the planned sets when no routine is scheduled', async () => {
    await openVolume({ workouts: [workout('w', 0, [entry(BENCH, [set(), set(), set()])])] })

    expect(muscleCard().getByText('3 done, 10 to 20')).toBeTruthy()
    expect(muscle('Chest').getAttribute('aria-label')).toBe('Chest, 3 sets, Room for more')
  })

  it('names a muscle with one set in the singular', async () => {
    await openVolume({ workouts: [workout('w', 0, [entry(BENCH, [set()])])] })

    expect(muscle('Chest').getAttribute('aria-label')).toBe('Chest, 1 set, Room for more')
  })

  it('lists muscles without a range under their own heading, with only a count', async () => {
    await openVolume({ workouts: [workout('w', 0, [entry(BENCH, [set()])])] })

    const heading = muscleCard().getByRole('heading', { name: 'No volume range' })
    expect(heading).toBeTruthy()
    expect(muscleCard().getAllByText('0 done').length).toBeGreaterThan(0)
    expect(muscle('Forearms').getAttribute('aria-label')).toBe('Forearms, 0 sets, No volume range')
  })

  it('tags a muscle whose range the lifter edited', async () => {
    await openVolume({ workouts: aWorkout(), volumeRanges: { chest: [6, 12] } })

    expect(muscleCard().getAllByText('edited').length).toBe(1)
    expect(muscleCard().getByText('3 done, 6 to 12')).toBeTruthy()
  })

  it('opens a muscle\'s reading from the map and clears it', async () => {
    await openVolume({ workouts: [workout('w', 0, [entry(BENCH, Array.from({ length: 12 }, () => set()))])] })

    await click(muscle('Chest'))
    const status = within(screen.getByRole('status'))
    expect(status.getByText('Chest')).toBeTruthy()
    expect(status.getByText('12 done, 10 to 20 · In range')).toBeTruthy()
    await click(muscle('Chest'))
    expect(screen.queryByRole('status')).toBeNull()
    await click(muscle('Chest'))
    await click(within(screen.getByRole('status')).getByRole('button', { name: 'Clear' }))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('opens the range editor', async () => {
    await openVolume({ workouts: aWorkout() })

    await click(button('Edit ranges', muscleCard()))
    expect(openDialog('Volume ranges')).toBeTruthy()
  })
})

const levelsCard = () => within(screen.getByRole('heading', { name: /^Strength levels/ }).closest('section'))
const liftRow = name => levelsCard().getByRole('article', { name })

describe('Stats strength levels', () => {
  it('asks for the lifter\'s sex first and sends them to Settings', async () => {
    await mount({ workouts: aWorkout() })

    expect(levelsCard().getByText('Set your sex under Settings, Profile to see strength levels.')).toBeTruthy()
    expect(levelsCard().queryByText('Bench press')).toBeNull()
    await click(button('Open Settings', levelsCard()))
    expect(navigate).toHaveBeenLastCalledWith('/settings')
  })

  it('asks for a weigh-in next and opens the weigh-in sheet', async () => {
    await mount({ sex: 'male', workouts: aWorkout() })

    expect(levelsCard().getByText('Log a weigh-in to see strength levels.')).toBeTruthy()
    expect(levelsCard().queryByText('Set your sex under Settings, Profile to see strength levels.')).toBeNull()
    expect(levelsCard().queryByText('Bench press')).toBeNull()
    await click(button('Log', levelsCard()))
    expect(openDialog('Log body weight')).toBeTruthy()
  })

  it('grades a lift trained lately, with its peak and the next level', async () => {
    await mount({ sex: 'male', bodyweight: [{ date: dayIso(2), weight: 80 }], workouts: [workout('w', 3, [entry(BENCH, [set({ weight: 100, r: 5, rir: 1 })])])] })

    const text = liftRow('Bench press').textContent
    expect(text).toContain('Intermediate')
    expect(text).toContain('Peak Intermediate')
    expect(text).toMatch(/Next: Advanced at 120\s+kg/)
    expect(levelsCard().queryByText('Set your sex under Settings, Profile to see strength levels.')).toBeNull()
    expect(levelsCard().queryByText('Log a weigh-in to see strength levels.')).toBeNull()
    expect(liftRow('Squat').textContent).toContain('not trained yet')
  })

  it('says a lift has lapsed and keeps its peak', async () => {
    await mount({ sex: 'male', bodyweight: [{ date: dayIso(100), weight: 80 }], workouts: [workout('w', 100, [entry(BENCH, [set({ weight: 100, r: 5, rir: 1 })])])] })

    const text = liftRow('Bench press').textContent
    expect(text).toContain('not trained lately')
    expect(text).toContain('Peak Intermediate')
  })

  it('says a lift lapsed even when it never reached a level', async () => {
    await mount({ sex: 'male', bodyweight: [{ date: dayIso(100), weight: 80 }], workouts: [workout('w', 100, [entry(BENCH, [set({ weight: 0, r: 5, rir: 1 })])])] })

    expect(liftRow('Bench press').textContent).toBe('Bench pressnot trained lately')
  })

  it('asks for a weigh-in near a lift that was trained without one', async () => {
    await mount({ sex: 'male', bodyweight: [{ date: dayIso(400), weight: 80 }], workouts: [workout('w', 3, [entry(BENCH, [set({ weight: 100, r: 5, rir: 1 })])])] })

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

    expect(screen.queryByRole('heading', { name: /^Effort/ })).toBeNull()
  })

  it('summarises average effort, hard share and how many sets were rated', async () => {
    await mount({ effort: 'rir', workouts: ratedWeeks() })

    expect(effortCard().getByText('average effort').nextElementSibling.textContent).toBe('2.2 RIR')
    expect(effortCard().getByText('at RIR 3 or harder').nextElementSibling.textContent).toBe('80%')
    expect(effortCard().getByText('5 of 6 finished sets rated')).toBeTruthy()
    expect(effortCard().getByText('RIR 0').parentElement.textContent).toContain('1 · 20%')
    expect(effortCard().getByText('RIR 4+')).toBeTruthy()
    expect(effortCard().queryByText(/switched off/)).toBeNull()
    expect(effortCard().getByRole('heading', { name: 'Week by week' })).toBeTruthy()
  })

  it('counts effort in RPE when the lifter rates that way, with the easy tail as a ceiling', async () => {
    await mount({ effort: 'rpe', workouts: ratedWeeks() })

    expect(effortCard().getByText('average effort').nextElementSibling.textContent).toBe('7.8 RPE')
    expect(effortCard().getByText('RPE ≤ 6')).toBeTruthy()
    expect(effortCard().getByText('RPE 10')).toBeTruthy()
  })

  it('tells the lifter effort rating is switched off while keeping the history', async () => {
    await mount({ effort: 'none', workouts: ratedWeeks() })

    expect(effortCard().getByText(/Effort per set is switched off/)).toBeTruthy()
  })

  it('leaves out the weekly chart when the sets come from one week', async () => {
    await mount({ effort: 'rir', workouts: [ratedWeeks()[1]] })

    expect(effortCard().queryByRole('heading', { name: 'Week by week' })).toBeNull()
  })

  it('says so when the window holds no rated sets', async () => {
    await mount({ effort: 'rir', workouts: [workout('old', 60, [entry(BENCH, [set({ rir: 2 })])])] })

    await click(radio('30d', effortCard()))
    expect(effortCard().getByText('No rated sets in this period.')).toBeTruthy()
    await click(radio('90d', effortCard()))
    expect(effortCard().queryByText('No rated sets in this period.')).toBeNull()
  })

  it('shows dashes until enough sets are rated to average', async () => {
    await mount({ effort: 'rir', workouts: [workout('w', 3, [entry(BENCH, [set({ rir: 2 })])])] })

    expect(effortCard().getByText('average effort').nextElementSibling.textContent).toBe('—')
    expect(effortCard().getByText('at RIR 3 or harder').nextElementSibling.textContent).toBe('—')
  })
})

describe('Stats activity and recent workouts', () => {
  it('opens the workout from a day with one workout, and the calendar from a day with several', async () => {
    await mount({ workouts: [
      workout('solo', 3, [entry(BENCH, [set()])], { name: 'Solo day' }),
      workout('a', 9, [entry(BENCH, [set()])], { name: 'Morning lift' }),
      workout('b', 9, [entry(BENCH, [set()])], { name: 'Evening lift' }),
    ] })
    const heatmap = within(screen.getByRole('heading', { name: /^Activity/ }).closest('section'))

    await click(heatmap.getByRole('button', { name: new RegExp('^' + dayIso(3)) }))
    expect(openDialog('Solo day')).toBeTruthy()
    useUI.setState({ sheets: [] })
    await click(heatmap.getByRole('button', { name: new RegExp('^' + dayIso(9)) }))
    expect(openDialog('January 2026')).toBeTruthy()
  })

  it('opens the workout from a day with Enter or Space, and not from another key', async () => {
    await mount({ workouts: [workout('solo', 3, [entry(BENCH, [set()])], { name: 'Solo day' })] })
    const heatmap = within(screen.getByRole('heading', { name: /^Activity/ }).closest('section'))
    const day = () => heatmap.getByRole('button', { name: new RegExp('^' + dayIso(3)) })

    expect(fireEvent.keyDown(day(), { key: 'a' })).toBe(true)
    expect(screen.queryByRole('dialog')).toBeNull()
    for (const key of ['Enter', ' ']) {
      let accepted
      await act(async () => { accepted = fireEvent.keyDown(day(), { key }) })
      expect(accepted, 'the key press is claimed, so the page does not scroll').toBe(false)
      expect(openDialog('Solo day')).toBeTruthy()
      useUI.setState({ sheets: [] })
    }
  })

  it('lists the latest workouts, opens one, and goes to the full history', async () => {
    await mount({ workouts: [
      workout('old', 9, [entry(BENCH, [set()])], { name: 'Older push' }),
      workout('new', 2, [entry(BENCH, [set()])], { name: 'Newer push' }),
    ] })
    const recent = within(screen.getByRole('heading', { name: 'Recent workouts' }).closest('section'))

    await click(recent.getByRole('button', { name: /^Newer push/ }))
    expect(openDialog('Newer push')).toBeTruthy()
    await click(button('All 2', recent))
    expect(navigate).toHaveBeenLastCalledWith('/history')
  })

  it('shows no recent workouts, muscle card or counts before the first workout', async () => {
    await mount({ workouts: [] })

    expect(screen.queryByRole('heading', { name: 'Recent workouts' })).toBeNull()
    expect(screen.queryByRole('radiogroup', { name: 'Muscle view' })).toBeNull()
    expect(screen.getByText('Finish your first workout to see progress curves here.')).toBeTruthy()
  })
})

describe('Stats body weight', () => {
  it('opens the goal and weigh-in sheets and shows the goal weight', async () => {
    await mount({ workouts: aWorkout(), targetW: 75 })
    const card = within(screen.getByRole('heading', { name: 'Body weight' }).closest('section'))

    await click(button('75', card))
    expect(openDialog('Goal weight')).toBeTruthy()
    useUI.setState({ sheets: [] })
    await click(button('Log', card))
    expect(openDialog('Log body weight')).toBeTruthy()
  })

  it('offers to set a goal when there is none', async () => {
    await mount({ workouts: aWorkout() })

    expect(button('Goal', within(screen.getByRole('heading', { name: 'Body weight' }).closest('section')))).toBeTruthy()
  })
})

const RUN = { id: 'run', name: 'Run', bodyPart: 'cardio', tg: 'cardio', sm: [], mode: 'cardio' }
const HOLD = { id: 'hold', name: 'Hold', bodyPart: 'waist', tg: 'abs', sm: [], mode: 'time' }
const exerciseCard = () => within(screen.getByRole('heading', { name: 'Exercise progress' }).closest('section'))

describe('Stats exercise picker and modes', () => {
  it('switches the progress card to another logged exercise', async () => {
    await mount({ customEx: [RUN], workouts: [
      workout('b', 3, [entry(BENCH, [set({ weight: 80 })])]),
      workout('r', 5, [entry('run', [{ done: true, min: 20, speed: 9 }])]),
    ] })

    expect(exerciseCard().getByText('Best set weight per workout')).toBeTruthy()
    await click(exerciseCard().getByRole('button', { name: /^Exercise/ }))
    const sheet = within(openDialog('Exercise progress'))
    await click(sheet.getByRole('button', { name: /^Run/ }))
    expect(exerciseCard().getByText('Top speed')).toBeTruthy()
    expect(exerciseCard().queryByText('Best set weight per workout')).toBeNull()
    expect(exerciseCard().getByText('20 min @ 9 km/h')).toBeTruthy()
  })

  it('reads a timed exercise as its longest hold, in seconds, with no metric choice', async () => {
    await mount({ customEx: [HOLD], workouts: [workout('h', 3, [entry('hold', [{ done: true, sec: 60 }])])] })

    expect(exerciseCard().getByText('Longest hold').nextElementSibling.textContent).toBe('60 s')
    expect(exerciseCard().getByText('per workout')).toBeTruthy()
    expect(exerciseCard().queryByText('Best')).toBeNull()
    expect(exerciseCard().queryByRole('radiogroup', { name: 'Exercise metric' })).toBeNull()
    expect(exerciseCard().queryByText(/^Strength/)).toBeNull()
  })

  it('shows a speed unit for cardio and hides the headline for a zero best', async () => {
    await mount({ customEx: [RUN], workouts: [workout('r', 5, [entry('run', [{ done: true, min: 20, speed: 9 }])])] })

    expect(exerciseCard().getByText('Top speed').nextElementSibling.textContent).toBe('9 km/h')
    expect(exerciseCard().getByText('per workout')).toBeTruthy()
    expect(exerciseCard().queryByText('Best')).toBeNull()
    cleanup()
    await mount({ workouts: [workout('z', 3, [entry(BENCH, [set({ weight: 0 })])])] })
    expect(exerciseCard().queryByText('Best')).toBeNull()
  })

  it('calls no hold Best when the exercise was lifted for reps before', async () => {
    await mount({ customEx: [HOLD], workouts: [
      workout('r', 5, [entry('hold', [set({ weight: 90 })])]),
      workout('h', 3, [entry('hold', [{ done: true, sec: 60 }])]),
    ] })

    expect(exerciseCard().getByText('Longest hold').nextElementSibling.textContent).toBe('60 s')
    expect(exerciseCard().queryByText('Best')).toBeNull()
  })

  it('calls no weighted hold\'s seconds Best', async () => {
    await mount({ customEx: [HOLD], workouts: [workout('h', 3, [entry('hold', [{ done: true, sec: 60, weight: 10, unit: 'kg' }])])] })

    expect(exerciseCard().getByText('Longest hold').nextElementSibling.textContent).toBe('60 s')
    expect(exerciseCard().queryByText('Best')).toBeNull()
  })

  it('headlines the Training log\'s Best over a reps chart, even from a heavier hold', async () => {
    await mount({ customEx: [HOLD], workouts: [
      workout('h', 5, [entry('hold', [{ done: true, sec: 30, weight: 100, unit: 'kg' }])]),
      workout('r', 3, [entry('hold', [set({ weight: 90 })])]),
    ] })

    expect(exerciseCard().getByText('Best').nextElementSibling.textContent).toBe('100 kg')
    expect(exerciseCard().getByText('Best set weight per workout')).toBeTruthy()
  })

  it('dates each logged session', async () => {
    await mount({ workouts: benchHistory() })

    expect(exerciseCard().getByText('Mon 19 Jan')).toBeTruthy()
    expect(exerciseCard().getByText('Mon 12 Jan')).toBeTruthy()
  })
})

describe('Stats exercise metric', () => {
  it('charts effort per workout when Effort is chosen, and hides the weight headline', async () => {
    await mount({ effort: 'rir', workouts: [
      ...benchHistory(),
      workout('w3', 1, [entry(BENCH, [set({ weight: 82, rir: 1 })])]),
    ] })

    expect(exerciseCard().getByText(/^A fuller dot means less left in the tank/)).toBeTruthy()
    expect(exerciseCard().queryByText('Average effort per workout')).toBeNull()
    await click(radio('Effort', exerciseCard()))
    expect(exerciseCard().getByText('Average effort per workout')).toBeTruthy()
    expect(exerciseCard().queryByText('Best')).toBeNull()
    expect(exerciseCard().queryByText(/^A fuller dot/)).toBeNull()
    expect(exerciseCard().getByRole('img', { name: /^Chart of 3 readings, latest 1\sRIR$/ })).toBeTruthy()
    await click(radio('Est. 1RM', exerciseCard()))
    expect(exerciseCard().queryByText('Average effort per workout')).toBeNull()
    expect(exerciseCard().queryByText(/^A fuller dot/)).toBeNull()
  })

  it('offers only Top set and Est. 1RM when effort is rated too rarely to draw', async () => {
    await mount({ workouts: [workout('w', 3, [entry(BENCH, [set({ weight: 80 })])])] })

    expect(radio('Top set', exerciseCard())).toBeTruthy()
    expect(radio('Est. 1RM', exerciseCard())).toBeTruthy()
    expect(exerciseCard().queryByRole('radio', { name: 'Effort' })).toBeNull()
    expect(exerciseCard().queryByText(/^A fuller dot/)).toBeNull()
  })

  it('dates the best estimate in the 1RM note', async () => {
    await mount({ workouts: benchHistory() })

    await click(radio('Est. 1RM', exerciseCard()))
    expect(exerciseCard().getByText(/^Best estimate from 80 kg × 8 on Mon 19 Jan — an estimate, not a tested max\.$/)).toBeTruthy()
  })

  it('reads a lift\'s strength level under its headline', async () => {
    await mount({ sex: 'male', bodyweight: [{ date: dayIso(2), weight: 80 }],
      workouts: [workout('w', 3, [entry(BENCH, [set({ weight: 80, r: 5 })])])] })

    expect(exerciseCard().getByText('Strength').parentElement.textContent).toMatch(/Intermediate · Peak Intermediate · Next: Advanced at 120/)
  })
})

describe('Stats muscle map readings', () => {
  it('reads each muscle\'s effective sets, whole numbers with one decimal', async () => {
    await mount({ workouts: benchHistory() })

    expect(muscle('Chest').getAttribute('aria-label')).toBe('Chest, 4.0 effective sets')
    expect(muscle('Triceps').getAttribute('aria-label')).toBe('Triceps, 1.6 effective sets')
    expect(muscle('Calves').getAttribute('aria-label')).toBe('Calves, not trained')
    await click(button('All', muscleCard()))
    expect(muscle('Calves').getAttribute('aria-label')).toBe('Calves, no hard sets')
  })

  it('says a selected muscle had no hard sets when only hard sets count', async () => {
    await mount({ effort: 'rir', workouts: benchHistory() })

    await click(button('All', muscleCard()))
    await click(muscle('Calves'))
    expect(within(screen.getByRole('status')).getByText('no hard sets')).toBeTruthy()
    expect(screen.getByText('No hard sets in this period')).toBeTruthy()
    await click(button('Hard', muscleCard()))
    expect(screen.getByText('Not trained in this period')).toBeTruthy()
    await click(muscle('Calves'))
    expect(within(screen.getByRole('status')).getByText('not trained')).toBeTruthy()
  })

  it('draws a static map of nothing trained when the window holds no workouts', async () => {
    await mount({ workouts: [benchHistory()[0]] })

    expect(screen.queryAllByRole('img', { name: 'Trained muscles map' }).length).toBe(0)
    await click(radio('Week', muscleCard()))
    expect(screen.getAllByRole('img', { name: 'Trained muscles map' }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('group', { name: 'Body map' })).toBeNull()
  })

  it('offers Show all only past five worked muscles', async () => {
    await mount({ workouts: [workout('five', 2, [entry('0028', [set()])])] })
    expect(screen.queryByRole('button', { name: /^Show all/ })).toBeNull()
    cleanup()
    await mount({ workouts: benchHistory() })
    expect(screen.queryByRole('button', { name: /^Show all/ })).toBeNull()
    cleanup()
    await mount({ workouts: allMuscles() })
    expect(screen.getByRole('button', { name: /^Show all/ })).toBeTruthy()
  })

  it('stops the page scrolling when a missed muscle is picked with Enter or Space', async () => {
    await mount({ workouts: benchHistory() })
    const chip = screen.getByRole('button', { name: 'Calves' })

    let enter, space, other
    await act(async () => { enter = fireEvent.keyDown(chip, { key: 'Enter' }) })
    await act(async () => { space = fireEvent.keyDown(chip, { key: ' ' }) })
    await act(async () => { other = fireEvent.keyDown(chip, { key: 'a' }) })
    expect(enter).toBe(false)
    expect(space).toBe(false)
    expect(other).toBe(true)
  })

  it('does not list a muscle twice in the Volume view', async () => {
    await mount({ workouts: aWorkout() })

    await click(radio('Volume', muscleCard()))
    expect(muscleCard().getAllByText('Forearms').length).toBe(1)
    expect(muscleCard().getAllByText('Chest').length).toBe(1)
  })

  it('shows each detrained muscle\'s retained strength once', async () => {
    await mount({ workouts: [workout('old', 40, [entry(BENCH, [set({ weight: 80 })])])] })

    await click(radio('90d', muscleCard()))
    await click(radio('Strength', muscleCard()))
    expect(muscle('Chest').getAttribute('aria-label')).toBe('Chest, 53%')
    expect(muscle('Calves').getAttribute('aria-label')).toBe('Calves, 50%')
    expect(muscleCard().getAllByText('53%').length).toBe(3)
  })

  it('keeps a fresh muscle at full strength and shows the exercises of each muscle picked in turn', async () => {
    await mount({ workouts: benchHistory() })

    await click(radio('Strength', muscleCard()))
    expect(muscle('Chest').getAttribute('aria-label')).toBe('Chest, 100%')
    await click(muscle('Chest'))
    expect(screen.getByText('primary')).toBeTruthy()
    await click(muscle('Triceps'))
    expect(screen.getByText('secondary')).toBeTruthy()
    expect(screen.queryByText('primary')).toBeNull()
    expect(screen.getByText(/^Est\. 1RM [\d.]+ kg · Mon 19 Jan$/)).toBeTruthy()
  })

  it('names the three recovery states and the strength scale in their legends', async () => {
    await mount({ workouts: benchHistory() })

    await click(radio('Fatigue', muscleCard()))
    for (const word of ['Fatigued', 'Recovering', 'Ready']) expect(muscleCard().getByText(word)).toBeTruthy()
    await click(radio('Strength', muscleCard()))
    expect(muscleCard().getByText('full')).toBeTruthy()
    expect(muscleCard().getByText('floor')).toBeTruthy()
  })
})

describe('Stats window and metric choices', () => {
  it('names each control group so a screen reader can tell them apart', async () => {
    await mount({ workouts: ratedWeeks() })

    expect(screen.getAllByRole('radiogroup', { name: 'Time window' }).length).toBe(3)
    expect(screen.getByRole('radiogroup', { name: 'Muscle view' })).toBeTruthy()
    expect(screen.getByRole('radiogroup', { name: 'Exercise metric' })).toBeTruthy()
  })

  const choose = async (group, names) => {
    for (const name of names) {
      await click(radio(name, group))
      expect(radio(name, group).getAttribute('aria-checked')).toBe('true')
    }
  }

  it('lets the lifter pick every muscle view and window', async () => {
    await mount({ workouts: benchHistory() })

    await choose(muscleCard(), ['Fatigue', 'Strength', 'Volume', 'Balance'])
    await choose(muscleCard(), ['Week', '30d', '90d', 'All'])
    expect(radio('All', muscleCard()).getAttribute('aria-checked')).toBe('true')
  })

  it('lets the lifter pick every effort window', async () => {
    await mount({ effort: 'rir', workouts: ratedWeeks() })

    await choose(effortCard(), ['30d', '90d', '1Y', 'All'])
    expect(radio('All', effortCard()).getAttribute('aria-checked')).toBe('true')
  })

  it('narrows the body weight chart to the chosen window', async () => {
    await mount({ workouts: aWorkout(), bodyweight: [
      { date: dayIso(200), weight: 85 }, { date: dayIso(60), weight: 82 }, { date: dayIso(10), weight: 80 },
    ] })
    const card = within(screen.getByRole('heading', { name: 'Body weight' }).closest('section'))
    const readings = () => card.getByRole('img', { name: /^Chart of/ }).getAttribute('aria-label').match(/of (\d+) readings/)[1]

    expect(readings()).toBe('2')
    await click(radio('1M', card))
    expect(readings()).toBe('1')
    await click(radio('1Y', card))
    expect(readings()).toBe('3')
    await click(radio('All', card))
    expect(readings()).toBe('3')
    await click(radio('3M', card))
    expect(readings()).toBe('2')
  })
})

describe('Stats tiles on first and best streak', () => {
  it('reads a single week as 1 week for both streaks', async () => {
    await mount({ workouts: [workout('w', 0, [entry(BENCH, [set()])])] })

    expect(button(/^Streak now/).textContent).toContain('1 week')
    expect(button(/^Best streak/).textContent).toContain('1 week')
    expect(button(/^Best streak/).textContent).not.toContain('weeks')
  })

  it('leaves the weight change uncoloured when there is nothing to compare', async () => {
    await mount({ workouts: aWorkout() })

    expect(within(button(/^Weight 30d/)).getByText('—').style.color).toBe('')
  })
})

describe('Stats choices that outlast a view or window switch', () => {
  it('keeps every worked muscle shown after the window and the view change', async () => {
    await mount({ workouts: allMuscles() })

    await click(muscleCard().getByRole('button', { name: /^Show all/ }))
    await click(muscleCard().getByRole('radio', { name: '90d' }))
    expect(muscleCard().getByRole('button', { name: 'Show top 5' })).toBeTruthy()
    await click(muscleCard().getByRole('radio', { name: 'Volume' }))
    await click(muscleCard().getByRole('radio', { name: 'Balance' }))
    expect(muscleCard().getByRole('button', { name: 'Show top 5' })).toBeTruthy()
    expect(muscleCard().getAllByText(/^[\d.]+ sets$/).length).toBeGreaterThan(5)
  })

  it('keeps the same map shapes from Fatigue to Strength, so their colours fade across', async () => {
    await mount({ workouts: benchHistory() })

    await click(muscleCard().getByRole('radio', { name: 'Fatigue' }))
    const chest = muscle('Chest')
    await click(muscleCard().getByRole('radio', { name: 'Strength' }))

    expect(muscle('Chest')).toBe(chest)
  })

  it('shows Top set for an exercise without an estimate and returns to Est. 1RM on one with it', async () => {
    await mount({ customEx: [RUN], workouts: [
      workout('b', 3, [entry(BENCH, [set()])]),
      workout('r', 5, [entry('run', [{ done: true, min: 20, speed: 9 }])]),
    ] })
    const pick = async name => {
      await click(exerciseCard().getByRole('button', { name: /^Exercise/ }))
      await click(within(openDialog('Exercise progress')).getByRole('button', { name }))
    }

    await click(exerciseCard().getByRole('radio', { name: 'Est. 1RM' }))
    await pick(/^Run/)
    expect(exerciseCard().getByText('Top speed')).toBeTruthy()
    expect(exerciseCard().queryByText(/an estimate, not a tested max/)).toBeNull()
    await pick(/^barbell bench press/i)
    expect(exerciseCard().getByText('Estimated 1RM per workout')).toBeTruthy()
  })

  it('falls back to the first exercise when the chosen one is no longer logged', async () => {
    const bench = workout('b', 3, [entry(BENCH, [set()])])
    await mount({ customEx: [RUN], workouts: [bench, workout('r', 5, [entry('run', [{ done: true, min: 20, speed: 9 }])])] })

    await click(exerciseCard().getByRole('button', { name: /^Exercise/ }))
    await click(within(openDialog('Exercise progress')).getByRole('button', { name: /^Run/ }))
    expect(exerciseCard().getByText('Top speed')).toBeTruthy()
    await act(async () => { useStore.getState().replaceState(profile({ customEx: [RUN], workouts: [bench] })) })

    expect(exerciseCard().getByText('Best set weight per workout')).toBeTruthy()
  })
})

describe('Stats readings no other test reaches', () => {
  it('lists an exercise with nothing to chart by its name alone', async () => {
    await mount({ workouts: [workout('z', 3, [entry(BENCH, [set({ weight: 0 })])])] })

    await click(exerciseCard().getByRole('button', { name: /^Exercise/ }))

    expect(within(openDialog('Exercise progress')).getByRole('button', { name: /^barbell bench press$/i })).toBeTruthy()
  })

  it('adds the effort of a Top set reading to its chart tooltip', async () => {
    await mount({ effort: 'rir', workouts: benchHistory() })

    fireEvent.mouseMove(exerciseCard().getByRole('img', { name: /^Chart of/ }), { clientX: 1000 })

    expect(exerciseCard().getByText(/80 kg · RIR 2$/)).toBeTruthy()
  })

  it('says a muscle is past what the training style aims for', async () => {
    await mount({ workouts: [workout('w', 0, [entry(BENCH, Array.from({ length: 25 }, () => set()))])] })

    await click(muscleCard().getByRole('radio', { name: 'Volume' }))

    expect(muscle('Chest').getAttribute('aria-label')).toBe('Chest, 25 sets, More than your style aims for')
  })
})
