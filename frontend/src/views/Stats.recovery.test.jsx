// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { within } from '@testing-library/react'
import { Window } from 'happy-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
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

async function mountStats(tab = 'muscles') {
  useStore.setState({ S: normalizeState({ ...JSON.parse(JSON.stringify(DEF)), ...fixture }, Date.now()) })
  installDom()
  await act(async () => { root.render(<MemoryRouter initialEntries={['/stats?tab=' + tab]}><Stats /></MemoryRouter>) })
  await act(async () => { await vi.dynamicImportSettled() })
  await mountSheetHost()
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

function buttonStarting(scope, text) {
  return [...scope.querySelectorAll('button')].find(button => button.textContent.trim().startsWith(text))
}

async function click(button) {
  expect(button, `expected a button named ${button?.textContent || 'unknown'}`).toBeTruthy()
  await act(async () => { button.dispatchEvent(new dom.MouseEvent('click', { bubbles: true })) })
}

const headline = () => container.querySelector('.page-line').textContent

async function openShow() {
  await click(container.querySelector('.page-line .linekey'))
  return modalContainer.querySelector('[role="dialog"]')
}

async function showView(name) {
  await click(buttonStarting(await openShow(), name))
}

async function tick(milliseconds) {
  await act(async () => { await vi.advanceTimersByTimeAsync(milliseconds) })
}

const muscle = name => within(container).getByRole('button', { name: new RegExp(`^${name},`) })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(BASE_NOW)
  resetFixture()
  useUI.setState({ sheets: [], progress: useUI.getInitialState().progress })
})

afterEach(async () => {
  await unmountSheetHost()
  await unmountStats()
  useUI.setState({ sheets: [], progress: useUI.getInitialState().progress })
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Stats muscle recovery view runtime', () => {
  it('dispatches real clicks through Sets, Fatigue, Strength and Volume and preserves selection', async () => {
    await mountStats()
    expect(headline()).toContain('Sets in 1 month')
    await click(muscle('Chest'))

    await showView('Fatigue')
    expect(container.textContent).toContain('Fatigue shows how recently each muscle was trained. High means rest.')
    expect(muscle('Chest').getAttribute('aria-pressed')).toBe('true')

    await showView('Strength kept')
    expect(container.textContent).toContain('Shows how much strength each muscle has kept. Train a muscle to bring it back up.')

    await showView('Volume')
    expect(container.textContent).toContain('Effective sets this week against each muscle’s volume range.')

    await showView('Sets')
    expect(headline()).toContain('in 1 month')
    expect(muscle('Chest').getAttribute('aria-pressed')).toBe('true')
  })

  it('updates the rendered Fatigue map on the real 60-second interval without remounting', async () => {
    await mountStats()
    await showView('Fatigue')
    await click(muscle('Chest'))

    const chestBeforeTick = muscle('Chest')
    expect(muscle('Chest').getAttribute('aria-label')).toBe('Chest, Fatigued')
    expect(headline()).toContain('Fatigued')

    await tick(60000)

    expect(muscle('Chest')).toBe(chestBeforeTick)
    expect(muscle('Chest').getAttribute('aria-label')).toBe('Chest, Recovering')
    expect(headline()).toContain('Recovering')
  })

  it('tapping This month opens the real monthly recap sheet with its rendered content', async () => {
    await mountStats('lifts&show=training')
    await click(buttonStarting(container, 'This month'))

    const dialog = modalContainer.querySelector('[role="dialog"]')
    expect(dialog).toBeTruthy()
    const recap = dialog.textContent
    expect(recap).toContain('January 2026')
    expect(recap).toContain('So far')
    for (const label of ['Workouts', 'Time trained', 'Weight lifted', 'Sets']) {
      expect(recap).toContain(label)
    }
  })
})

it('shows a Profile custom exercise and its available progress controls before global registration', async () => {
  resetFixture([0, 1, 2].map(day => workout(`custom-${day}`, BASE_NOW - day * DAY, [
    entry('custom-press', [set(true, { rir: 2 })]),
  ])))
  fixture.customEx = [{ id: 'custom-press', name: 'Custom press', bodyPart: 'chest', tg: 'pectorals', eq: 'barbell', sm: [] }]
  await mountStats('lifts')
  expect(container.querySelector('h1').textContent).toBe('Custom press')
  expect(container.querySelectorAll('section:first-of-type .line .day')).toHaveLength(3)
  await click(container.querySelector('.lift-line .linekey'))
  const choices = modalContainer.querySelector('[role="dialog"]').textContent
  expect(choices).toContain('Est. 1RM')
  expect(choices).toContain('Effort')
})

it('keeps the Hard-set control usable when the selected window has only easy ratings', async () => {
  resetFixture([workout('easy', BASE_NOW, [entry('1254', [set(true, { rir: 5 })])])])
  await mountStats()
  await click(within(await openShow()).getByRole('switch', { name: 'Hard sets only' }))
  expect(headline()).toMatch(/^Sets in 1 month/)
  const again = within(await openShow()).getByRole('switch', { name: 'Hard sets only' })
  expect(again.getAttribute('aria-checked')).toBe('true')
  expect(/** @type {HTMLButtonElement} */ (again).disabled).toBe(false)
})

it('refreshes the body-weight chart on the shared minute clock without a Workout', async () => {
  resetFixture([])
  const edge = BASE_NOW - 90 * DAY + 30000
  fixture.bodyweight = [{ date: iso(edge), t: edge, weight: 80 }, { date: iso(BASE_NOW), t: BASE_NOW, weight: 79 }]
  await mountStats('weight')
  const chartLabel = () => within(container).getByRole('slider', { name: /^Chart of/ }).getAttribute('aria-label')
  expect(chartLabel()).toMatch(/^Chart of 2 readings?, latest 79\u00a0kg$/)
  await tick(60000)
  expect(chartLabel()).toMatch(/^Chart of 1 readings?, latest 79\u00a0kg$/)
})
