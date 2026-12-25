// @vitest-environment happy-dom
import { act } from 'react'
import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanupViewTest, entry, renderWorkoutApp, resetViewTestState } from '../test/view-harness.jsx'
import { openSheets, sheetField, tapInSheet, topSheet, typeInSheet } from '../test/sheet-host.jsx'
import { logSet } from '../test/workout-page.jsx'
import { useStore } from '../store/useStore.ts'

let view

beforeEach(() => {
  vi.useFakeTimers()
  resetViewTestState()
})

afterEach(() => {
  cleanupViewTest(view)
  vi.useRealTimers()
})

const bench = weight => [entry('0025', [{ weight, r: 8, done: false }, { weight, r: 8, done: false }])]
const firstSet = () => useStore.getState().S.active.entries[0].sets[0]
const tap = name => act(() => { tapInSheet(name) })

describe('checking the weight before a set is logged', () => {
  it('logs an ordinary weight without asking', () => {
    view = renderWorkoutApp(bench(60))
    logSet()
    expect(openSheets()).toEqual([])
    expect(firstSet()).toMatchObject({ weight: 60, done: true })
  })

  it('leaves an unlikely weight unlogged when the lifter goes back to change it', () => {
    view = renderWorkoutApp(bench(950))
    logSet()
    expect(screen.getByRole('heading', { name: /950.kg, is that right/ })).toBeTruthy()
    tap('Change it')
    expect(firstSet().done).toBe(false)
  })

  it('logs an unlikely weight once the lifter confirms it', () => {
    view = renderWorkoutApp(bench(950))
    logSet()
    tap('Yes, log it')
    expect(firstSet()).toMatchObject({ weight: 950, done: true })
  })

  it('asks for a missing weight and logs the set with the answer', () => {
    view = renderWorkoutApp(bench(0))
    logSet()
    expect(firstSet().done).toBe(false)
    act(() => { typeInSheet('Weight (kg)', 40) })
    tap('Log set')
    expect(firstSet()).toMatchObject({ weight: 40, done: true })
  })

  it('steps the missing weight by 2.5, never below 0, and logs what it shows', () => {
    view = renderWorkoutApp(bench(0))
    logSet()
    expect(openSheets()).toHaveLength(1)
    const shows = value => expect(sheetField('Weight (kg)')).toHaveProperty('value', value)
    tap('Decrease by 2.5 kg')
    shows('0')
    tap('Increase by 2.5 kg')
    tap('Increase by 2.5 kg')
    shows('5')
    tap('Decrease by 2.5 kg')
    shows('2.5')
    tap('Log set')
    expect(openSheets()).toEqual([])
    expect(firstSet()).toMatchObject({ weight: 2.5, done: true })
  })

  it('keeps Log set off while the missing weight is still 0', () => {
    view = renderWorkoutApp(bench(0))
    logSet()
    const log = () => within(topSheet()).getByRole('button', { name: 'Log set' })
    expect(log()).toHaveProperty('disabled', true)
    tap('Increase by 2.5 kg')
    expect(log()).toHaveProperty('disabled', false)
    tap('Decrease by 2.5 kg')
    expect(log()).toHaveProperty('disabled', true)
  })

  it('still lets the lifter log a set without weight', () => {
    view = renderWorkoutApp(bench(0))
    logSet()
    tap('Log it without weight')
    expect(openSheets()).toEqual([])
    expect(firstSet()).toMatchObject({ weight: 0, done: true })
  })
})

describe('the pause after a rest is skipped', () => {
  it('marks Log set unavailable until it accepts taps again', () => {
    view = renderWorkoutApp(bench(60))
    logSet()
    act(() => { vi.advanceTimersByTime(1000) })
    act(() => { screen.getByRole('button', { name: 'Skip rest' }).click() })
    const paused = () => screen.getByRole('button', { name: 'Log set' }).getAttribute('aria-disabled')
    expect(paused()).toBe('true')
    act(() => { vi.advanceTimersByTime(1000) })
    expect(paused()).toBe('false')
  })
})
