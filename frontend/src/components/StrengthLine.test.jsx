// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { within } from '@testing-library/dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useUI } from '../store/useUI.ts'
import { ExerciseStrengthLine } from './StrengthLine.tsx'

let container
let root

const reading = (over = {}) => ({
  reason: null,
  everTrained: true,
  trainedLately: true,
  current: { level: 'Novice', ratio: 1 },
  peak: { level: 'Intermediate', ratio: 1.2 },
  next: { level: 'Advanced', weight: 120 },
  ...over,
})

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  container.remove()
  root = null
  container = null
})

async function show(over, unit = 'kg') {
  await act(async () => { root.render(<ExerciseStrengthLine reading={reading(over)} unit={unit} />) })
  return container.textContent
}

describe('ExerciseStrengthLine', () => {
  it('asks for sex or a weigh-in instead of levels when the reading has a reason', async () => {
    expect(await show({ reason: 'sex' })).toContain('Set your sex to see strength levels.')
    expect(await show({ reason: 'weighIn' })).toContain('Log a weigh-in to see strength levels.')
  })

  it('opens the choice of sex from its button', async () => {
    useUI.setState({ sheets: [] })
    await show({ reason: 'sex' })
    await act(async () => { within(container).getByRole('button', { name: 'Set sex' }).click() })
    const [opened] = useUI.getState().sheets
    await act(async () => { root.render(opened.render(() => {})) })
    expect(within(container).getByRole('heading', { name: 'Sex' })).toBeTruthy()
    useUI.setState({ sheets: [] })
  })

  it('shows current, peak and next levels for a lift trained lately', async () => {
    const text = await show({})
    expect(text).toContain('Novice')
    expect(text).toContain('Peak Intermediate')
    expect(text).toContain('Next: Advanced at 120')
    expect(text).not.toContain('Needs a weigh-in')
    expect(text).not.toContain('not trained')
  })

  it('calls a level-less current reading Below Beginner', async () => {
    const text = await show({ current: { level: null, ratio: 0.5 }, peak: null, next: null })
    expect(text.trim()).toBe('Strength Below Beginner')
  })

  it('asks for a weigh-in near the lift when trained lately with no current level', async () => {
    const text = await show({ current: null, peak: { level: 'Elite', ratio: 2 }, next: null })
    expect(text).toContain('Needs a weigh-in near this lift')
    expect(text).toContain('Peak Elite')
  })

  it('shows peak and lapsed, without current or next, when not trained lately', async () => {
    const text = await show({ trainedLately: false })
    expect(text).toContain('Peak Intermediate')
    expect(text).toContain('not trained lately')
    expect(text).not.toContain('Next:')
  })

  it('says not trained yet for a lift never trained', async () => {
    const text = await show({ trainedLately: false, everTrained: false, current: null, peak: null, next: null })
    expect(text).toContain('not trained yet')
    expect(text).not.toContain('not trained lately')
  })
  it('leaves the peak out when it is the level held now', async () => {
    const text = await show({ current: { level: 'Elite', ratio: 2 }, peak: { level: 'Elite', ratio: 2.1 }, next: null })
    expect(text.trim()).toBe('Strength Elite')
  })
})
