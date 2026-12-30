// @vitest-environment happy-dom
import { act } from 'react'
import { cleanup, render, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isoOf } from '../lib/dates.ts'
import { DEF } from '../lib/profile/index.ts'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { seedProfile } from '../test/seed-profile.js'
import { ANDROID, DESKTOP, SAFARI, browseWith } from '../test/phone-browser.js'
import { openSheets, tapInSheet, topSheet } from '../test/sheet-host.jsx'
import { saveJsonFile } from '../platform/json-file.ts'
import { keepInstallPrompt } from '../platform/install.ts'
import Modals from '../components/Modals.tsx'
import StarterCard from '../components/StarterCard.tsx'
import { remindAfterWorkout } from './after-workout.tsx'

vi.mock('../platform/json-file.ts', async orig => ({ ...(await orig()), saveJsonFile: vi.fn(async () => 'shared') }))

const DAY = 86400000
const NOW = new Date(2026, 10, 9, 18).getTime()

const trained = (count, lastExport = null) => seedProfile(s => {
  s.workouts = Array.from({ length: count }, (_, i) => {
    const start = NOW - (count - i) * 2 * DAY
    return { id: 'w' + i, date: isoOf(new Date(start)), start, end: start + 3600000, name: 'Push Day', routineId: null, bw: null, entries: [{ id: '0025', target: { reps: 8, weight: 60 }, sets: [{ weight: 60, r: 8, done: true }] }] }
  })
  s.lastExport = lastExport
})
const appear = () => act(async () => { remindAfterWorkout() })
const remind = async () => {
  await appear()
  await act(async () => { vi.advanceTimersByTime(1000) })
}
const tap = name => act(async () => { tapInSheet(name) })
const at = time => vi.setSystemTime(time)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  at(NOW)
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
  useUI.setState({ sheets: [], toastMsg: '' })
  localStorage.clear()
  vi.mocked(saveJsonFile).mockClear()
  browseWith(DESKTOP, { touch: 0 })
  render(<Modals />)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('the backup reminder after a workout', () => {
  it('waits for the third workout', async () => {
    trained(2)
    await remind()
    expect(openSheets()).toEqual([])
    trained(3)
    await remind()
    expect(topSheet().textContent).toContain('Your first 3 workouts are only on this phone.')
  })

  it('counts every workout of a lifter who never backed up', async () => {
    trained(39)
    await remind()
    expect(topSheet().textContent).toContain('Your 39 workouts are only on this phone.')
  })

  it('comes back once the last backup is more than 14 days old, with the workouts since', async () => {
    trained(10, NOW - 14 * DAY)
    await remind()
    expect(openSheets()).toEqual([])
    trained(10, NOW - 16 * DAY - 1)
    await remind()
    expect(topSheet().textContent).toContain('Your last backup was 16 days ago. The 8 workouts since then are only on this phone.')
  })

  it('asks at once when the last backup is dated in the future, without counting from that date', async () => {
    trained(10, NOW + 364 * DAY)
    await remind()
    expect(topSheet().textContent).toContain("Your last backup is dated in the future, so Sky can't tell how old it is. Your latest workouts may only be on this phone.")
    await tap('Not now')
    at(NOW + 13 * DAY)
    await remind()
    expect(openSheets()).toEqual([])
    at(NOW + 14 * DAY + 1000)
    await remind()
    await tap('Back up now')
    expect(useStore.getState().S.lastExport).toBe(Date.now())
    await act(async () => { vi.advanceTimersByTime(1000) })
    await remind()
    expect(openSheets()).toEqual([])
  })

  it('waits two weeks after Not now', async () => {
    trained(3)
    await remind()
    await tap('Not now')
    at(NOW + 13 * DAY)
    await remind()
    expect(openSheets()).toEqual([])
    at(NOW + 14 * DAY + 1000)
    await remind()
    expect(openSheets()).toHaveLength(1)
  })

  it('backs up, and stays quiet afterwards', async () => {
    trained(3)
    await remind()
    await tap('Back up now')
    expect(saveJsonFile).toHaveBeenCalledOnce()
    expect(useStore.getState().S.lastExport).toBe(NOW + 1000)
    await remind()
    expect(openSheets()).toEqual([])
  })

  it.each(/** @type {const} */ (['cancelled', 'failed']))('asks after the next workout when the backup was %s', async outcome => {
    vi.mocked(saveJsonFile).mockResolvedValueOnce(outcome)
    trained(3)
    await remind()
    await tap('Back up now')
    expect(useStore.getState().S.lastExport).toBeNull()
    await remind()
    expect(openSheets()).toHaveLength(1)
  })
})

describe('a second tap on Done', () => {
  it.each([
    ['the backup panel', 3, DESKTOP],
    ['the Android install offer', 1, ANDROID],
  ])('does not answer %s, which rises under the finger', async (_panel, workouts, browser) => {
    browseWith(browser)
    trained(workouts)
    await appear()
    await act(async () => { vi.advanceTimersByTime(900) })
    await tap('Not now')
    expect(openSheets()).toHaveLength(1)
    await act(async () => { vi.advanceTimersByTime(100) })
    await tap('Not now')
    expect(openSheets()).toEqual([])
  })

  it('does not start a backup either', async () => {
    trained(3)
    await appear()
    await tap('Back up now')
    expect(saveJsonFile).not.toHaveBeenCalled()
  })
})

describe('a panel nobody answered', () => {
  it.each([
    ['backup', 3, DESKTOP, 'sky_backup_asked'],
    ['Android install', 1, ANDROID, 'sky_install_asked'],
  ])('leaves the %s question open until it is closed', async (_panel, workouts, browser, key) => {
    browseWith(browser)
    trained(workouts)
    await remind()
    expect(localStorage.getItem(key)).toBeNull()
    await tap('Close')
    expect(localStorage.getItem(key)).not.toBeNull()
  })
})

describe('the install offer on Android', () => {
  it('comes once after a workout, with steps when the browser has no prompt', async () => {
    browseWith(ANDROID)
    trained(1)
    await remind()
    expect(topSheet().textContent).toContain('Your log comes with it.')
    expect(topSheet().textContent).toContain('Tap the browser menu')
    await tap('Not now')
    await remind()
    expect(openSheets()).toEqual([])
  })

  it('opens the prompt the browser offered', async () => {
    browseWith(ANDROID)
    keepInstallPrompt()
    const prompt = vi.fn(async () => {})
    window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt }))
    trained(1)
    await remind()
    await tap('Add to Home Screen')
    expect(prompt).toHaveBeenCalledOnce()
  })

  it('lets the backup go first', async () => {
    browseWith(ANDROID)
    trained(3)
    await remind()
    expect(within(topSheet()).getByRole('heading', { name: 'Back up your log' })).toBeTruthy()
    await tap('Not now')
    await remind()
    expect(within(topSheet()).getByRole('heading', { name: 'Add Sky to your Home Screen' })).toBeTruthy()
  })

  it('is not made on an iPhone, which would leave the log behind', async () => {
    browseWith(SAFARI)
    trained(1)
    await remind()
    expect(openSheets()).toEqual([])
  })
})

describe('the install step on an iPhone', () => {
  const start = () => {
    const card = render(<StarterCard onBuild={() => {}} />)
    return () => act(async () => { within(card.container).getByRole('button', { name: 'Load starter plan' }).click() })
  }
  const routines = () => useStore.getState().S.routines.length

  it('comes before the first plan is loaded, and again if it was only closed', async () => {
    browseWith(SAFARI)
    const load = start()
    await load()
    expect(topSheet().textContent).toContain('Safari and the Home Screen keep separate logs')
    expect(routines()).toBe(0)
    await tap('Close')
    expect(routines()).toBe(0)
    await load()
    await tap('Keep using Safari')
    expect(routines()).toBe(3)
    expect(openSheets()).toEqual([])
  })

  it('is not asked again after Keep using Safari', async () => {
    browseWith(SAFARI)
    const load = start()
    await load()
    await tap('Keep using Safari')
    useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
    await load()
    expect(routines()).toBe(3)
  })

  it.each([
    ['Sky is installed', () => browseWith(SAFARI, { installed: true })],
    ['the phone is an Android', () => browseWith(ANDROID)],
    ['there is a log to leave behind', () => { browseWith(SAFARI); trained(1) }],
  ])('is skipped when %s', async (_when, given) => {
    given()
    const load = start()
    await load()
    expect(openSheets()).toEqual([])
    expect(routines()).toBe(3)
  })
})
