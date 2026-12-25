// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import Stats from './Stats.tsx'
import { useStore } from '../store/useStore.ts'
import { seedProfile } from '../test/seed-profile.js'
import { DEF } from '../lib/profile/index.ts'
import { todayISO, isoOf } from '../lib/dates.ts'

let container
let root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  if (container) container.remove()
  root = null
  container = null
})

function trainedWeeksAgo(n) {
  const d = new Date(todayISO() + 'T12:00:00')
  d.setDate(d.getDate() - 7 * n)
  return { id: `w-${n}`, date: isoOf(d), name: 'Push', entries: [{ id: 'lift', sets: [{ done: true, weight: 60, r: 5 }] }] }
}

function row(label) {
  return [...container.querySelectorAll('.line')].find(el => el.querySelector('.nm')?.textContent === label)?.textContent
}

describe('Stats counts row streak', () => {
  it('shows the current and best week streak from the overview', async () => {
    seedProfile(s => { s.workouts = [trainedWeeksAgo(1), trainedWeeksAgo(0)] })

    await act(async () => { root.render(<MemoryRouter initialEntries={['/stats?show=training']}><Stats /></MemoryRouter>) })

    expect(row('Streak now')).toBe('Streak nowweeks2')
    expect(row('Best streak')).toBe('Best streakweeks2')
  })

  it('keeps best above current once a missed week breaks the run', async () => {
    seedProfile(s => { s.workouts = [trainedWeeksAgo(3), trainedWeeksAgo(2), trainedWeeksAgo(0)] })

    await act(async () => { root.render(<MemoryRouter initialEntries={['/stats?show=training']}><Stats /></MemoryRouter>) })

    expect(row('Streak now')).toBe('Streak nowweek1')
    expect(row('Best streak')).toBe('Best streakweeks2')
  })
})
