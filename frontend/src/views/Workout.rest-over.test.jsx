// @vitest-environment happy-dom
import { act } from 'react'
import { within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { entry, resetViewTestState, renderWorkoutApp, cleanupViewTest } from '../test/view-harness.jsx'

vi.mock('../platform/sound.ts', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let view

const sets = () => [1, 2, 3].map(() => ({ weight: 20, r: 8, done: false }))

const page = () => within(view.container)
const pass = ms => act(() => { vi.advanceTimersByTime(ms) })
const tap = name => act(() => { page().getByRole('button', { name }).click() })
const doneSets = () => useStore.getState().S.active.entries.flatMap(e => e.sets).filter(s => s.done).length

function restAfterOneSet(entries = [entry('1001', sets())]) {
  view = renderWorkoutApp(entries)
  act(() => { useStore.getState().actProfile({ type: 'setField', field: 'restSec', value: 60 }) })
  pass(1000)
  tap('Log set')
}

beforeEach(() => {
  vi.useFakeTimers()
  resetViewTestState()
})

afterEach(() => {
  cleanupViewTest(view)
  view = null
})

describe('the end of a rest on the logging page', () => {
  it('says so above Log set and counts on until the set is logged', () => {
    restAfterOneSet()
    pass(60_000)
    expect(page().getByRole('alert').textContent).toBe('Rest over')
    expect(page().getByText('+0:00')).toBeTruthy()
    pass(75_000)
    expect(page().getByText('+1:15')).toBeTruthy()
    tap('Log set')
    expect(page().queryByText('Rest over')).toBeNull()
  })

  it('ignores a tap meant for Skip rest in the first second', () => {
    restAfterOneSet()
    pass(60_000)
    const before = doneSets()
    pass(900)
    tap('Log set')
    expect(doneSets()).toBe(before)
    pass(100)
    tap('Log set')
    expect(doneSets()).toBe(before + 1)
  })

  it('says nothing after Skip rest', () => {
    restAfterOneSet()
    pass(1000)
    tap('Skip rest')
    pass(5000)
    expect(page().getByRole('button', { name: 'Log set' })).toBeTruthy()
    expect(page().queryByText('Rest over')).toBeNull()
  })

  it('clears after a superset set that starts no rest', () => {
    restAfterOneSet([{ ...entry('1001', sets()), group: 'g1' }, { ...entry('1002', sets()), group: 'g1' }])
    act(() => { useUI.getState().startRest(5, () => false) })
    pass(5000)
    pass(1000)
    expect(page().getByRole('alert').textContent).toBe('Rest over')
    tap('Log set')
    expect(page().queryByText('Rest over')).toBeNull()
  })
})
