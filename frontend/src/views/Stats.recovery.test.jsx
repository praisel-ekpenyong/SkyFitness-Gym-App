// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { within } from '@testing-library/react'
import { Window } from 'happy-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Stats from './Stats.tsx'
import Modals from '../components/Modals.tsx'
import { isoOf } from '../lib/dates.ts'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { DEF, normalizeState } from '../lib/profile/index.ts'

const DAY = 86400000
const HOUR = 3600000
const BASE_NOW = Date.UTC(2026, 0, 22, 12)

const fixture = {
  unit: 'kg', body: 'male', effort: 'rir', targetW: null,
  bodyweight: [], routines: [], workouts: [],
}

vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }))

let dom
let root
let container
let modalRoot
let modalContainer

function iso(timestamp) {
  return isoOf(new Date(timestamp))
}

function set(done, extra = {}) {
  return { done, weight: 80, r: 8, unit: 'kg', ...extra }
}

function workout(id, start, entries) {
  return { id, date: iso(start), start, unit: 'kg', entries }
}

function entry(id, sets) {
  return { id, sets }
}

function lifecycleWorkouts(now = BASE_NOW) {
  const ageWhenSixSetsStopReadingFatigued = 50 * HOUR + 120000
  const fatigueEdge = now - (ageWhenSixSetsStopReadingFatigued - 30000)
  const balanceEdge = now - (30 * DAY - 30000)
  const strengthEdge = now - (14 * DAY - 30000)
  return [
    workout('fatigue-edge', fatigueEdge, [entry('1254', Array.from({ length: 6 }, () => set(true, { rir: 0 })))]),
    workout('balance-edge', balanceEdge, [entry('1254', [set(true, { rir: 2 })])]),
    workout('strength-edge', strengthEdge, [entry('1001', [set(true, { rir: 2 })])]),
    workout('abs-completed', now - 20 * DAY, [entry('1002', [set(true, { rir: 2 })])]),
    workout('abs-undone', now - DAY, [entry('1002', [set(false, { rir: 0 })])]),
  ]
}

function resetFixture(workouts = lifecycleWorkouts()) {
  fixture.customEx = []
  fixture.unit = 'kg'
  fixture.bodyweight = []
  fixture.workouts = workouts
}

function installDom() {
  dom = new Window({ url: 'http://localhost/' })
  globalThis.window = dom
  globalThis.document = dom.document
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.navigator })
  for (const key of ['HTMLElement', 'HTMLIFrameElement', 'Node', 'Element', 'Event', 'MouseEvent']) {
    globalThis[key] = dom[key]
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
}

async function mountStats() {
  useStore.setState({ S: normalizeState({ ...JSON.parse(JSON.stringify(DEF)), ...fixture }, Date.now()) })
  installDom()
  await act(async () => { root.render(React.createElement(Stats)) })
  await act(async () => { await vi.dynamicImportSettled() })
}

async function unmountStats() {
  if (!root) return
  await act(async () => { root.unmount() })
  root = null
  container = null
  dom.close()
  dom = null
}

async function mountSheetHost() {
  modalContainer = document.createElement('div')
  document.body.append(modalContainer)
  modalRoot = createRoot(modalContainer)
  await act(async () => { modalRoot.render(React.createElement(Modals)) })
}

async function unmountSheetHost() {
  if (!modalRoot) return
  await act(async () => { modalRoot.unmount() })
  modalContainer.remove()
  modalRoot = null
  modalContainer = null
}

function muscleCard() {
  return [...container.querySelectorAll('.card')].find(card =>
    [...card.querySelectorAll('.seg button')].some(button =>
      ['Balance', 'Fatigue', 'Strength', 'Volume'].includes(button.textContent.trim())))
}

function buttonWithText(scope, text) {
  return [...scope.querySelectorAll('button')].find(button => button.textContent.trim() === text)
}

function viewButton(text) {
  return buttonWithText(muscleCard(), text)
}

function balanceRangeButton(text) {
  return buttonWithText(muscleCard().querySelectorAll('.seg')[1], text)
}

async function click(button) {
  expect(button, `expected a button named ${button?.textContent || 'unknown'}`).toBeTruthy()
  await act(async () => { button.dispatchEvent(new dom.MouseEvent('click', { bubbles: true })) })
}

async function tick(milliseconds) {
  await act(async () => { await vi.advanceTimersByTimeAsync(milliseconds) })
}

const muscle = name => within(muscleCard()).getByRole('button', { name: new RegExp(`^${name},`) })
const expectPressed = button => expect(button?.getAttribute('aria-checked')).toBe('true')

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(BASE_NOW)
  resetFixture()
  useUI.setState({ sheets: [] })
})

afterEach(async () => {
  await unmountSheetHost()
  await unmountStats()
  useUI.setState({ sheets: [] })
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Stats muscle recovery view runtime', () => {
  it('dispatches real clicks through Balance, Fatigue, and Strength and preserves selection', async () => {
    await mountStats()
    expectPressed(viewButton('Balance'))
    expectPressed(balanceRangeButton('30d'))

    await click(balanceRangeButton('30d'))
    await click(buttonWithText(muscleCard(), 'All'))
    await click(muscle('Chest'))
    expect(buttonWithText(muscleCard(), 'Hard')).toBeTruthy()

    await click(viewButton('Fatigue'))
    expectPressed(viewButton('Fatigue'))
    expect(container.textContent).toContain('Fatigue shows how recently each muscle was trained. High means rest.')
    expect(muscle('Chest').getAttribute('aria-pressed')).toBe('true')

    await click(viewButton('Strength'))
    expectPressed(viewButton('Strength'))
    expect(container.textContent).toContain('Strength shows retained muscle strength. Train again to reset it.')

    await click(viewButton('Volume'))
    expectPressed(viewButton('Volume'))
    expect(container.textContent).toContain("Effective sets this week against each muscle's volume range.")
    expect(container.textContent).toContain('No volume range')

    await click(viewButton('Balance'))
    expectPressed(balanceRangeButton('30d'))
    expect(buttonWithText(muscleCard(), 'Hard')).toBeTruthy()
    expect(muscle('Chest').getAttribute('aria-pressed')).toBe('true')
  })

  it('labels each Strength row with the Retained strength its bar draws', async () => {
    await mountStats()
    await click(viewButton('Strength'))

    const rows = [...muscleCard().querySelectorAll('.mrow')]
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) {
      const bar = row.querySelector('.bar i').style.width
      expect(bar).toMatch(/^\d+%$/)
      expect(row.querySelector('.v').textContent).toBe(bar)
    }
  })

  it('updates the rendered Fatigue map on the real 60-second interval without remounting', async () => {
    await mountStats()
    await click(viewButton('Fatigue'))
    await click(muscle('Chest'))

    const chestBeforeTick = muscle('Chest')
    expect(muscle('Chest').getAttribute('aria-label')).toBe('Chest, Fatigued')
    expect(within(muscleCard()).getByRole('status').textContent).toContain('Fatigued')

    await tick(60000)

    expect(muscle('Chest')).toBe(chestBeforeTick)
    expect(muscle('Chest').getAttribute('aria-label')).toBe('Chest, Recovering')
    expect(within(muscleCard()).getByRole('status').textContent).toContain('Recovering')
  })

  it('tapping This month opens the real monthly recap sheet with its rendered content', async () => {
    await mountStats()
    await mountSheetHost()

    const monthTile = [...container.querySelectorAll('.tile')].find(tile =>
      tile.textContent.includes('This month')
    )
    expect(monthTile).toBeTruthy()
    await click(monthTile)

    const sheets = useUI.getState().sheets
    expect(sheets).toHaveLength(1)
    expect(sheets[0].render).toBeTypeOf('function')

    const dialog = modalContainer.querySelector('[role="dialog"]')
    expect(dialog).toBeTruthy()
    const recap = dialog.textContent
    expect(recap).toContain('January 2026')
    expect(recap).toContain('So far')
    for (const label of ['Workouts', 'Time trained', 'Volume', 'Sets']) {
      expect(recap).toContain(label)
    }
  })
})

it('shows a Profile custom exercise and its available progress controls before global registration', async () => {
  resetFixture([0, 1, 2].map(day => workout(`custom-${day}`, BASE_NOW - day * DAY, [
    entry('custom-press', [set(true, { rir: 2 })]),
  ])))
  fixture.customEx = [{ id: 'custom-press', name: 'Custom press', bodyPart: 'chest', tg: 'pectorals', eq: 'barbell', sm: [] }]
  await mountStats()
  expect(container.textContent).toContain('Custom press')
  expect(buttonWithText(container, 'Est. 1RM')).toBeTruthy()
  expect(buttonWithText(container, 'Effort')).toBeTruthy()
  expect(container.querySelectorAll('.exercise-session-item')).toHaveLength(3)
})

it('keeps the Hard-set control usable when the selected window has only easy ratings', async () => {
  resetFixture([workout('easy', BASE_NOW, [entry('1254', [set(true, { rir: 5 })])])])
  await mountStats()
  await click(buttonWithText(muscleCard().querySelector('.card-head'), 'All'))
  expect(muscleCard().textContent).toContain('by sets worked')
  expect(buttonWithText(muscleCard().querySelector('.card-head'), 'All')).toBeTruthy()
})

it('refreshes the body-weight chart on the shared minute clock without a Workout card', async () => {
  resetFixture([])
  const edge = BASE_NOW - 90 * DAY + 30000
  fixture.bodyweight = [{ date: iso(edge), t: edge, weight: 80 }, { date: iso(BASE_NOW), t: BASE_NOW, weight: 79 }]
  await mountStats()
  const weightCard = [...container.querySelectorAll('.card')].find(card => card.querySelector('h2')?.textContent === 'Body weight')
  expect(weightCard).toBeTruthy()
  const chartLabel = () => within(weightCard).getByRole('img', { name: /^Chart of/ }).getAttribute('aria-label')
  expect(chartLabel()).toMatch(/^Chart of 2 readings?, latest 79\u00a0kg$/)
  await tick(60000)
  expect(chartLabel()).toMatch(/^Chart of 1 readings?, latest 79\u00a0kg$/)
})

describe('MuscleBalance expansion and a11y', () => {
  function multiMuscleWorkouts() {
    return [
      workout('w-7muscles', BASE_NOW - DAY, [
        { id: 'ex-chest', muscleWeights: { chest: 1 }, sets: [set(true, { weight: 100, r: 8 })] },
        { id: 'ex-quads', muscleWeights: { quadriceps: 1 }, sets: [set(true, { weight: 120, r: 8 })] },
        { id: 'ex-hams', muscleWeights: { hamstring: 1 }, sets: [set(true, { weight: 90, r: 8 })] },
        { id: 'ex-glutes', muscleWeights: { gluteal: 1 }, sets: [set(true, { weight: 80, r: 8 })] },
        { id: 'ex-back', muscleWeights: { 'upper-back': 1 }, sets: [set(true, { weight: 70, r: 8 })] },
        { id: 'ex-shoulders', muscleWeights: { deltoids: 1 }, sets: [set(true, { weight: 50, r: 8 })] },
        { id: 'ex-biceps', muscleWeights: { biceps: 1 }, sets: [set(true, { weight: 30, r: 8 })] },
      ]),
    ]
  }

  it('displays top 5 muscles by default and expands to show all worked muscles on toggle', async () => {
    resetFixture(multiMuscleWorkouts())
    await mountStats()

    const card = muscleCard()
    expect(card).toBeTruthy()

    let rows = card.querySelectorAll('.mrow')
    expect(rows).toHaveLength(5)

    const toggleBtn = buttonWithText(card, 'Show all (9)')
    expect(toggleBtn).toBeTruthy()

    await click(toggleBtn)
    rows = card.querySelectorAll('.mrow')
    expect(rows).toHaveLength(9)
    expect(buttonWithText(card, 'Show top 5')).toBeTruthy()

    await click(buttonWithText(card, 'Show top 5'))
    rows = card.querySelectorAll('.mrow')
    expect(rows).toHaveLength(5)
    expect(buttonWithText(card, 'Show all (9)')).toBeTruthy()
  })

  it('makes missed muscle chips interactive and selects muscle in inspector with a11y attributes', async () => {
    resetFixture(multiMuscleWorkouts())
    await mountStats()

    const card = muscleCard()
    const missedChip = card.querySelector('.mchip.miss')
    expect(missedChip).toBeTruthy()
    expect(missedChip.getAttribute('role')).toBe('button')
    expect(missedChip.getAttribute('tabindex')).toBe('0')

    await click(missedChip)

    const inspector = card.querySelector('.muscle-inspector')
    expect(inspector).toBeTruthy()
    expect(inspector.getAttribute('role')).toBe('status')
    expect(inspector.getAttribute('aria-live')).toBe('polite')
    expect(inspector.textContent).toContain('not trained')

    await click(buttonWithText(inspector, 'Clear'))
    expect(card.querySelector('.muscle-inspector')).toBeNull()

    const chipAgain = card.querySelector('.mchip.miss')
    await act(async () => {
      chipAgain.dispatchEvent(new dom.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(card.querySelector('.muscle-inspector')).toBeTruthy()
  })

  it('names each muscle on the map across Balance, Fatigue, and Strength views', async () => {
    resetFixture(multiMuscleWorkouts())
    await mountStats()

    expect(muscle('Chest').getAttribute('aria-label')).toMatch(/Chest.*effective sets/)
    expect(muscle('Calves').getAttribute('aria-label')).toMatch(/Calves.*not trained/)

    await click(viewButton('Fatigue'))
    expect(muscle('Chest').getAttribute('aria-label')).toMatch(/Chest.*(Fatigued|Recovering|Ready)/)

    await click(viewButton('Strength'))
    expect(muscle('Chest').getAttribute('aria-label')).toMatch(/Chest.*%/)
  })
})
