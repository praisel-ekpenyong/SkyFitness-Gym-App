// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { fireEvent, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Modals from '../components/Modals.tsx'
import { useStore } from '../store/useStore.ts'
import { seedProfile } from '../test/seed-profile.js'
import { useUI } from '../store/useUI.ts'
import { DEF } from '../lib/profile/index.ts'
import { setNav } from '../platform/nav.ts'
import { fmtDate, todayISO } from '../lib/dates.ts'
import { changeWeighInSheet, weighInSheet, goalSheet } from './bodyweight.tsx'

let container
let root
let navigated

const screen = () => within(container)
const field = name => /** @type {HTMLInputElement} */ (screen().getByRole('textbox', { name }))
const button = name => /** @type {HTMLButtonElement} */ (screen().getByRole('button', { name }))

const open = async opener => {
  await act(async () => { root.render(<Modals />) })
  await act(async () => { opener() })
}

const seed = entries => seedProfile(s => {
  s.unit = 'kg'
  s.bodyweight = entries
})

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
  navigated = []
  setNav(dest => { navigated.push(dest) })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => { useUI.setState({ sheets: [] }) })
  if (root) await act(async () => { root.unmount() })
  container?.remove()
  root = null
  container = null
  setNav(() => {})
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('weigh-in sheet', () => {
  it('steps down as well as up, and stops at 1 and at 300', async () => {
    seed([{ date: '2026-01-01', weight: 82.8, t: 1 }])
    await open(() => weighInSheet())
    const weight = () => field('Body weight (kg)')

    fireEvent.click(screen().getByRole('button', { name: 'Decrease by 0.1 kg' }))
    expect(weight().value).toBe('82.7')

    fireEvent.change(weight(), { target: { value: '1' } })
    fireEvent.click(screen().getByRole('button', { name: 'Decrease by 0.1 kg' }))
    expect(weight().value).toBe('1')

    fireEvent.change(weight(), { target: { value: '300' } })
    fireEvent.click(screen().getByRole('button', { name: 'Increase by 0.1 kg' }))
    expect(weight().value).toBe('300')
  })

  it('refuses to save a cleared field and stays open', async () => {
    seed([{ date: '2026-01-01', weight: 82.8, t: 1 }])
    const onDone = vi.fn()
    await open(() => weighInSheet({ required: true, onDone }))

    fireEvent.change(field('Body weight (kg)'), { target: { value: '' } })
    fireEvent.click(screen().getByRole('button', { name: 'Save and start' }))

    expect(screen().getByText('Enter a valid weight')).toBeTruthy()
    expect(useUI.getState().toastMsg).toBe('')
    expect(onDone).not.toHaveBeenCalled()
    expect(useUI.getState().sheets).toHaveLength(1)
    expect(useStore.getState().S.bodyweight).toEqual([{ date: '2026-01-01', weight: 82.8, t: 1 }])

    const weight = field('Body weight (kg)')
    expect(document.activeElement).toBe(weight)
    expect(weight.getAttribute('aria-invalid')).toBe('true')
    fireEvent.change(weight, { target: { value: '8' } })
    expect(screen().queryByText('Enter a valid weight')).toBeNull()
  })

  it('saving without a workout waiting to start closes, with no message', async () => {
    seed([{ date: '2026-01-01', weight: 80, t: 1 }])
    await open(() => weighInSheet())

    expect(screen().getByRole('heading', { name: 'Log body weight' })).toBeTruthy()
    expect(container.textContent).toContain(fmtDate(todayISO(), true))
    fireEvent.click(screen().getByRole('button', { name: 'Save' }))

    expect(useUI.getState().toastMsg).toBe('')
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useStore.getState().S.bodyweight.at(-1).weight).toBe(80)
  })

  it('choosing a different workout leaves without weighing in, and a required sheet hides recent weigh-ins', async () => {
    seed([{ date: '2026-01-01', weight: 82.8, t: 1 }])
    const onDone = vi.fn()
    await open(() => weighInSheet({ required: true, onDone }))

    expect(screen().queryByText('Recent weigh-ins')).toBeNull()
    fireEvent.click(screen().getByRole('button', { name: 'Choose a different workout' }))

    expect(navigated).toEqual(['/workout'])
    expect(onDone).not.toHaveBeenCalled()
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useStore.getState().S.bodyweight).toHaveLength(1)
  })

  it('starting without weighing in closes a required sheet that was given no callback', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    seed([{ date: '2026-01-01', weight: 82.8, t: 1 }])
    await open(() => weighInSheet({ required: true }))

    fireEvent.click(screen().getByRole('button', { name: 'Start without weighing in' }))

    expect(errors.mock.calls.flat().join(' ')).not.toContain('is not a function')
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useStore.getState().S.bodyweight).toHaveLength(1)
  })

  it('starts empty with no weigh-in yet, and saves nothing until a weight is typed', async () => {
    seed([])
    const onDone = vi.fn()
    await open(() => weighInSheet({ required: true, onDone }))
    const weight = field('Body weight (kg)')
    const save = () => fireEvent.click(screen().getByRole('button', { name: 'Save and start' }))

    expect(weight.value).toBe('')
    expect(button('Decrease by 0.1 kg').disabled).toBe(true)
    expect(button('Increase by 0.1 kg').disabled).toBe(true)
    fireEvent.focus(weight)
    fireEvent.blur(weight)
    save()
    expect(screen().getByText('Enter a valid weight')).toBeTruthy()
    expect(useUI.getState().toastMsg).toBe('')
    expect(onDone).not.toHaveBeenCalled()
    expect(useStore.getState().S.bodyweight).toEqual([])

    fireEvent.change(weight, { target: { value: '64.5' } })
    fireEvent.click(screen().getByRole('button', { name: 'Increase by 0.1 kg' }))
    save()
    expect(onDone).toHaveBeenCalledWith(64.6)
    expect(useStore.getState().S.bodyweight.map(b => b.weight)).toEqual([64.6])
  })

  it('shows no recent list with no weigh-in yet', async () => {
    seed([])
    await open(() => weighInSheet())

    expect(screen().queryByText('Recent weigh-ins')).toBeNull()
  })

  it('keeps a cleared field empty when the lifter leaves it', async () => {
    seed([{ date: '2026-01-01', weight: 82.8, t: 1 }])
    await open(() => weighInSheet())
    const weight = field('Body weight (kg)')

    fireEvent.change(weight, { target: { value: '' } })
    fireEvent.blur(weight)

    expect(weight.value).toBe('')
    fireEvent.click(screen().getByRole('button', { name: 'Save' }))
    expect(screen().getByText('Enter a valid weight')).toBeTruthy()
    expect(useUI.getState().toastMsg).toBe('')
    expect(useStore.getState().S.bodyweight).toHaveLength(1)
  })

  it('lists only the three latest weigh-ins, newest first', async () => {
    seed([
      { date: '2026-01-01', weight: 91, t: 1 },
      { date: '2026-01-02', weight: 92, t: 2 },
      { date: '2026-01-03', weight: 93, t: 3 },
      { date: '2026-01-04', weight: 94, t: 4 },
    ])
    await open(() => weighInSheet())

    expect(screen().getByText('Recent weigh-ins')).toBeTruthy()
    expect(container.textContent).toContain('Sun 4 Jan')
    const text = container.textContent
    expect(text.indexOf('94')).toBeLessThan(text.indexOf('93'))
    expect(text.indexOf('93')).toBeLessThan(text.indexOf('92'))
    expect(text).not.toContain('91')
  })
})

const MONDAY = new Date(2026, 10, 9, 18, 30).getTime()
const setToday = () => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(MONDAY) }
const noon = (year, month, day) => new Date(year, month - 1, day, 12).getTime()
const log = () => useStore.getState().S.bodyweight
const click = async el => { await act(async () => { fireEvent.click(el) }) }
const top = () => within(screen().getAllByRole('dialog').at(-1))
const week = () => [
  { date: '2026-11-03', weight: 83, t: 3 },
  { date: '2026-11-05', weight: 83.4, t: 5 },
  { date: '2026-11-07', weight: 82.8, t: 7 },
]

describe('logging for another day', () => {
  const openDays = () => click(screen().getByRole('button', { name: /^(Today, )?\w{3} \d+ \w{3}( \d{4})?$/ }))
  const pick = name => click(top().getByRole('button', { name }))

  beforeEach(setToday)

  it('saves on the earlier day that was picked, and leaves the other days alone', async () => {
    seed(week())
    await open(() => weighInSheet())
    await openDays()
    await pick('Sun 8 Nov')

    expect(screen().getByRole('button', { name: 'Sun 8 Nov' })).toBeTruthy()
    await click(button('Increase by 0.1 kg'))
    await click(button('Save'))

    expect(log()).toEqual([...week(), { date: '2026-11-08', weight: 82.9, t: noon(2026, 11, 8) }])
    expect(useUI.getState().toastMsg).toBe('')
    expect(useUI.getState().sheets).toHaveLength(0)
  })

  it('starts an empty day from the weigh-in before it, unless a weight was already typed', async () => {
    seed(week())
    await open(() => weighInSheet())
    await openDays()
    await pick('Wed 4 Nov')
    expect(field('Body weight (kg)').value).toBe('83')

    fireEvent.change(field('Body weight (kg)'), { target: { value: '84.2' } })
    await openDays()
    await pick('Fri 6 Nov')
    expect(field('Body weight (kg)').value).toBe('84.2')
  })

  it('shows what a weighed day already holds, over anything typed, and saving replaces only that day', async () => {
    seed(week())
    await open(() => weighInSheet())
    fireEvent.change(field('Body weight (kg)'), { target: { value: '90' } })
    await openDays()
    await pick(/^Thu 5 Nov, 83\.4\skg$/)
    expect(field('Body weight (kg)').value).toBe('83.4')

    fireEvent.change(field('Body weight (kg)'), { target: { value: '83.6' } })
    await click(button('Save'))

    expect(log()).toEqual([week()[0], { date: '2026-11-05', weight: 83.6, t: 5 }, week()[2]])
  })

  it('goes back to today from the calendar', async () => {
    seed(week())
    await open(() => weighInSheet())
    await openDays()
    await pick('Sun 8 Nov')
    await openDays()
    await pick('Mon 9 Nov')

    expect(screen().getByRole('button', { name: 'Today, Mon 9 Nov' })).toBeTruthy()
    await click(button('Save'))
    expect(log().at(-1)).toEqual({ date: '2026-11-09', weight: 82.8, t: MONDAY })
  })

  it('offers no day still to come, and no month after this one', async () => {
    seed(week())
    await open(() => weighInSheet())
    await openDays()

    expect(top().getByRole('button', { name: 'Tue 10 Nov' })).toHaveProperty('disabled', true)
    expect(top().getByRole('button', { name: 'Mon 9 Nov' })).toHaveProperty('disabled', false)
    expect(top().getByRole('button', { name: 'Next month' })).toHaveProperty('disabled', true)
    await click(top().getByRole('button', { name: 'Previous month' }))
    expect(top().getByRole('button', { name: 'Sat 31 Oct' })).toHaveProperty('disabled', false)
    expect(top().getByRole('button', { name: 'Next month' })).toHaveProperty('disabled', false)
  })

  it.each([
    ['no weigh-ins', [], 'No weigh-ins this month'],
    ['one', week().slice(0, 1), '1 weigh-in, 83\u00a0kg'],
    ['several at one weight', week().slice(0, 2).map(b => ({ ...b, weight: 83 })), '2 weigh-ins, 83\u00a0kg'],
    ['several', week(), '3 weigh-ins, 82.8 to 83.4\u00a0kg'],
  ])('sums up a month with %s', async (_, entries, summary) => {
    seed(entries)
    await open(() => weighInSheet())
    await openDays()
    expect(top().getByText(summary, { normalizer: s => s })).toBeTruthy()
  })

  it('names the year of a day in another year', async () => {
    seed(week())
    await open(() => weighInSheet())
    await openDays()
    for (let i = 0; i < 11; i++) await click(top().getByRole('button', { name: 'Previous month' }))
    await pick('Thu 4 Dec')
    expect(screen().getByRole('button', { name: 'Thu 4 Dec 2025' })).toBeTruthy()
  })

  it('keeps the check-in before a workout on today', async () => {
    seed(week())
    await open(() => weighInSheet({ required: true }))
    expect(screen().queryByRole('button', { name: /Nov/ })).toBeNull()
  })
})

describe('changing a weigh-in', () => {
  beforeEach(setToday)

  it('saves the new weight on its own day and keeps its time', async () => {
    seed(week())
    await open(() => changeWeighInSheet('2026-11-05'))

    expect(screen().getByRole('dialog', { name: 'Thu 5 Nov' })).toBeTruthy()
    await click(button('Decrease by 0.1 kg'))
    await click(button('Save'))

    expect(log()).toEqual([week()[0], { date: '2026-11-05', weight: 83.3, t: 5 }, week()[2]])
    expect(useUI.getState().toastMsg).toBe('')
    expect(useUI.getState().sheets).toHaveLength(0)
  })

  it('rewrites nothing when the weight was not changed, so one logged in pounds stays as it was logged', async () => {
    const inPounds = { date: '2026-11-05', weight: 183.7, t: 5, unit: /** @type {const} */ ('lb') }
    seed([inPounds])
    await open(() => changeWeighInSheet('2026-11-05'))

    expect(field('Body weight (kg)').value).toBe('83.3')
    fireEvent.focus(field('Body weight (kg)'))
    fireEvent.blur(field('Body weight (kg)'))
    await click(button('Save'))

    expect(log()).toEqual([inPounds])
    expect(useUI.getState().sheets).toHaveLength(0)
  })

  it('refuses a cleared weight and stays open', async () => {
    seed(week())
    await open(() => changeWeighInSheet('2026-11-05'))
    fireEvent.change(field('Body weight (kg)'), { target: { value: '' } })
    await click(button('Save'))

    expect(screen().getByText('Enter a valid weight')).toBeTruthy()
    expect(useUI.getState().toastMsg).toBe('')
    expect(useUI.getState().sheets).toHaveLength(1)
    expect(log()).toEqual(week())
  })

  it('deletes only after a yes', async () => {
    seed(week())
    await open(() => changeWeighInSheet('2026-11-05'))
    const ask = async answer => {
      await click(button('Delete weigh-in'))
      await click(within(screen().getByRole('alertdialog', { name: 'Delete weigh-in for Thu 5 Nov?' })).getByRole('button', { name: answer }))
    }

    await ask('Cancel')
    expect(log()).toEqual(week())
    await ask('Delete')
    expect(log()).toEqual([week()[0], week()[2]])
    expect(useUI.getState().toastMsg).toBe('')
    expect(useUI.getState().sheets).toHaveLength(0)
  })
})

describe('goal weight sheet', () => {
  it('refuses to save a cleared field and stays open', async () => {
    seedProfile(s => { s.unit = 'kg'; s.targetW = 75 })
    await open(goalSheet)

    fireEvent.change(field('Goal weight (kg)'), { target: { value: '' } })
    fireEvent.click(screen().getByRole('button', { name: 'Save goal' }))

    expect(screen().getByText('Enter a valid weight')).toBeTruthy()
    expect(useUI.getState().toastMsg).toBe('')
    expect(useStore.getState().S.targetW).toBe(75)
    expect(useUI.getState().sheets).toHaveLength(1)
  })

  it('starts from the saved goal and saves a new one, with no message', async () => {
    seedProfile(s => {
      s.unit = 'kg'
      s.targetW = 75
      s.bodyweight = [{ date: '2026-01-01', weight: 80, t: 1 }]
    })
    await open(goalSheet)

    expect(field('Goal weight (kg)').value).toBe('75')
    fireEvent.change(field('Goal weight (kg)'), { target: { value: '78' } })
    fireEvent.click(screen().getByRole('button', { name: 'Save goal' }))

    expect(useStore.getState().S.targetW).toBe(78)
    expect(useUI.getState().toastMsg).toBe('')
    expect(useUI.getState().sheets).toHaveLength(0)
  })

  it('starts empty with no goal and no weigh-in, and sets nothing until a weight is typed', async () => {
    seed([])
    await open(goalSheet)

    expect(field('Goal weight (kg)').value).toBe('')
    expect(screen().queryByRole('button', { name: 'Delete goal' })).toBeNull()

    fireEvent.click(screen().getByRole('button', { name: 'Save goal' }))
    expect(screen().getByText('Enter a valid weight')).toBeTruthy()
    expect(useUI.getState().toastMsg).toBe('')
    expect(useStore.getState().S.targetW).toBeNull()

    fireEvent.change(field('Goal weight (kg)'), { target: { value: '72' } })
    fireEvent.click(screen().getByRole('button', { name: 'Save goal' }))

    expect(useStore.getState().S.targetW).toBe(72)
    expect(useUI.getState().toastMsg).toBe('')
  })
})
