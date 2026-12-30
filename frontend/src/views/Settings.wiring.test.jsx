// @vitest-environment happy-dom
import { act } from 'react'
import { fireEvent, within } from '@testing-library/react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  wake: true,
  saveJsonFile: vi.fn(async () => 'downloaded'),
  readTextFile: vi.fn(),
}))
vi.mock('../platform/wakelock.ts', () => ({ wakeLockSupported: () => mocks.wake }))
vi.mock('../platform/json-file.ts', () => ({ saveJsonFile: mocks.saveJsonFile, readTextFile: mocks.readTextFile }))

const { default: Settings } = await import('./Settings.tsx')
const { useStore } = await import('../store/useStore.ts')
const { seedProfile } = await import('../test/seed-profile.js')
const { useUI } = await import('../store/useUI.ts')
const { DEF } = await import('../lib/profile/index.ts')
const { setNav } = await import('../platform/nav.ts')

let container
let root
let sheetCleanups = []
let navs = []

const renderSettings = async () => { await act(async () => { root.render(<Settings />) }) }
const rowByTitle = title => within(container).getByText(title, { exact: true }).closest('button')
const groupOf = name => within(container).getByRole('radiogroup', { name })
const radioOf = (group, name) => within(group).getByRole('radio', { name })
const setS = mut => seedProfile(mut)

async function renderSheet(sheet) {
  const c = document.createElement('div')
  document.body.appendChild(c)
  const r = createRoot(c)
  sheetCleanups.push(async () => { await act(async () => { r.unmount() }); c.remove() })
  await act(async () => { r.render(sheet.render(() => {})) })
  return within(c)
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  mocks.wake = true
  mocks.saveJsonFile.mockClear()
  mocks.readTextFile.mockClear()
  navs = []
  setNav(to => { navs.push(to) })
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
  useUI.setState({ sheets: [], toastMsg: '' })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  sheetCleanups = []
})

afterEach(async () => {
  for (const cleanup of sheetCleanups) await cleanup()
  sheetCleanups = []
  if (root) await act(async () => { root.unmount() })
  container?.remove()
  root = null
  container = null
  setNav(() => {})
})

describe('Settings last backup', () => {
  const line = () => within(container).getByText(/backup (yet|today|\d+ days? ago)$/i).textContent
  it.each([
    [null, 'No backup yet'],
    [0, 'Last backup today'],
    [1, 'Last backup 1 day ago'],
    [3, 'Last backup 3 days ago'],
  ])('after %s days reads “%s”', async (ago, text) => {
    const day = new Date()
    day.setHours(12, 0, 0, 0)
    if (ago != null) day.setDate(day.getDate() - ago)
    setS(s => { s.lastExport = ago == null ? null : day.getTime() })
    await renderSettings()
    expect(line()).toBe(text)
  })

  it('says a backup dated days ahead is in the future, on the screen and before a reset', async () => {
    const ahead = new Date()
    ahead.setDate(ahead.getDate() + 30)
    setS(s => { s.bodyweight = [{ date: '2026-11-01', weight: 80 }]; s.lastExport = ahead.getTime() })
    await renderSettings()
    expect(within(container).getByText('Last backup is dated in the future')).toBeTruthy()
    await act(async () => { fireEvent.click(rowByTitle('Reset everything')) })
    const sheet = await renderSheet(useUI.getState().sheets.at(-1))
    expect(sheet.getByText(/Last backup is dated in the future\./)).toBeTruthy()
  })
})

describe('Settings backup banner', () => {
  it('offers a backup when there is data and the last export is old', async () => {
    setS(s => { s.bodyweight = [{ date: '2026-11-01', weight: 80 }]; s.lastExport = null })
    await renderSettings()
    expect(within(container).getByText('Time for a backup?')).toBeTruthy()
  })

  it('offers a backup when the old export date was saved as text', async () => {
    setS(s => { s.bodyweight = [{ date: '2026-11-01', weight: 80 }]; s.lastExport = '2020-10-09' })
    await renderSettings()
    expect(within(container).getByText('Time for a backup?')).toBeTruthy()
  })

  it('stays quiet when the last export was recent', async () => {
    setS(s => { s.bodyweight = [{ date: '2026-11-01', weight: 80 }]; s.lastExport = Date.now() })
    await renderSettings()
    expect(within(container).queryByText('Time for a backup?')).toBeNull()
  })

  it('stays quiet when there is no data to back up, however old the last export is', async () => {
    setS(s => { s.lastExport = null })
    await renderSettings()
    expect(within(container).queryByText('Time for a backup?')).toBeNull()
  })
})

describe('Settings backup buttons', () => {
  const backups = () => within(container).getAllByRole('button', { name: 'Back up now' }).length
  const weighed = { bodyweight: [{ date: '2026-11-01', weight: 80 }] }

  it.each([
    ['only the row after a recent backup', { ...weighed, lastExport: Date.now() }, false, 1],
    ['the row and the large button when a backup is due', { ...weighed, lastExport: null }, false, 2],
    ['only the row when there is nothing to back up', { lastExport: null }, false, 1],
    ['both when a saved copy is failing, however recent the backup', { ...weighed, lastExport: Date.now() }, true, 2],
  ])('shows %s', async (_, profile, copyFailing, count) => {
    setS(s => { Object.assign(s, profile) })
    useStore.setState({ storageHealth: copyFailing ? 'degraded' : 'ok' })
    await renderSettings()
    expect(backups()).toBe(count)
    await act(async () => { useStore.setState({ storageHealth: 'ok' }) })
  })
})

describe('Settings profile values', () => {
  it('shows Male for a male profile', async () => {
    setS(s => { s.sex = 'male' })
    await renderSettings()
    const row = rowByTitle('Sex')
    expect(row.textContent).toContain('Male')
    expect(row.textContent).toContain('Used only for strength levels')
  })

  it('shows Female for a female profile', async () => {
    setS(s => { s.sex = 'female' })
    await renderSettings()
    const row = rowByTitle('Sex')
    expect(row.textContent).toContain('Female')
  })

  it('shows no sex value while unset', async () => {
    await renderSettings()
    const row = rowByTitle('Sex')
    expect(row.textContent).toContain('Not set. Needed for strength levels.')
    expect(row.textContent).not.toContain('Male')
    expect(row.textContent).not.toContain('Female')
  })

  it('shows the birth year and its subtitle once set', async () => {
    setS(s => { s.birthYear = 1990 })
    await renderSettings()
    const row = rowByTitle('Birth year')
    expect(row.textContent).toContain('1990')
    expect(row.textContent).toContain('Used only for strength levels from age 40')
  })

  it('shows no birth year while unset', async () => {
    await renderSettings()
    const row = rowByTitle('Birth year')
    expect(row.textContent).toContain('Not set. Strength levels ignore your age.')
    expect(row.textContent).not.toContain('Stryker was here!')
  })
})

describe('Settings segmented controls', () => {
  it('checks Female for a female body diagram and switching updates the profile', async () => {
    setS(s => { s.body = 'female' })
    await renderSettings()
    const body = groupOf('Body diagram')
    expect(radioOf(body, 'Female').getAttribute('aria-checked')).toBe('true')
    expect(radioOf(body, 'Male').getAttribute('aria-checked')).toBe('false')
    await act(async () => { radioOf(body, 'Male').click() })
    expect(useStore.getState().S.body).toBe('male')
  })

  it('defaults an unset body diagram to Male', async () => {
    setS(s => { s.body = null })
    await renderSettings()
    expect(radioOf(groupOf('Body diagram'), 'Male').getAttribute('aria-checked')).toBe('true')
  })

  it('checks the stored effort scale and defaults an unset effort to Off', async () => {
    setS(s => { s.effort = 'rpe' })
    await renderSettings()
    const effort = groupOf('Effort per set')
    expect(radioOf(effort, 'RPE').getAttribute('aria-checked')).toBe('true')
    expect(radioOf(effort, 'Off').getAttribute('aria-checked')).toBe('false')
    await act(async () => { radioOf(effort, 'RIR').click() })
    expect(useStore.getState().S.effort).toBe('rir')
  })

  it('checking the current weight unit during a workout stays silent', async () => {
    setS(s => { s.active = { id: 'a', date: '2026-11-18', unit: 'kg', cur: 0, entries: [] } })
    useUI.setState({ toastMsg: '' })
    await renderSettings()
    await act(async () => { radioOf(groupOf('Weight unit'), 'kg').click() })
    expect(useUI.getState().toastMsg).toBe('')
    expect(useStore.getState().S.unit).toBe('kg')
  })
})

describe('Settings switches', () => {
  it('reflects Sounds off and turning it on updates the profile', async () => {
    setS(s => { s.sound = false })
    await renderSettings()
    const sw = within(container).getByRole('switch', { name: 'Sounds' })
    expect(sw.getAttribute('aria-checked')).toBe('false')
    await act(async () => { sw.click() })
    expect(useStore.getState().S.sound).toBe(true)
  })

  it('reflects Sounds on by default and turning it off updates the profile', async () => {
    await renderSettings()
    const sw = within(container).getByRole('switch', { name: 'Sounds' })
    expect(sw.getAttribute('aria-checked')).toBe('true')
    await act(async () => { sw.click() })
    expect(useStore.getState().S.sound).toBe(false)
  })

  it('asks for body weight by default, and turning it off updates the profile', async () => {
    await renderSettings()
    const sw = within(container).getByRole('switch', { name: 'Ask for body weight' })
    expect(sw.getAttribute('aria-checked')).toBe('true')
    await act(async () => { sw.click() })
    expect(useStore.getState().S.askWeighIn).toBe(false)
  })

  it('reflects keep-awake off, and turning it on updates the profile', async () => {
    setS(s => { s.keepAwake = false })
    await renderSettings()
    const sw = within(container).getByRole('switch', { name: 'Keep screen awake' })
    expect(sw.getAttribute('aria-checked')).toBe('false')
    expect(sw.hasAttribute('disabled')).toBe(false)
    await act(async () => { sw.click() })
    expect(useStore.getState().S.keepAwake).toBe(true)
  })

  it('shows keep screen awake as unsupported and disabled when the browser has no wake lock', async () => {
    mocks.wake = false
    await renderSettings()
    expect(within(container).getByText('Not supported in this browser.')).toBeTruthy()
    const sw = within(container).getByRole('switch', { name: 'Keep screen awake' })
    expect(sw.getAttribute('aria-checked')).toBe('false')
    expect(sw.hasAttribute('disabled')).toBe(true)
  })
})

describe('Settings rest duration', () => {
  it('shows the stored rest and picking another duration updates the profile', async () => {
    await renderSettings()
    expect(rowByTitle('Rest between sets').textContent).toContain('1:30')
    await act(async () => { rowByTitle('Rest between sets').click() })
    const sheet = useUI.getState().sheets.at(-1)
    expect(sheet).toBeTruthy()
    const withinSheet = await renderSheet(sheet)
    await act(async () => { withinSheet.getByRole('button', { name: '2:00' }).click() })
    expect(useStore.getState().S.restSec).toBe(120)
  })
})

describe('Settings header and reset', () => {
  it('the back button goes to Plan, or to the page it was opened from', async () => {
    await renderSettings()
    await act(async () => { within(container).getByRole('button', { name: 'Back' }).click() })
    await act(async () => { root.render(<Settings back="/stats" />) })
    await act(async () => { within(container).getByRole('button', { name: 'Back' }).click() })
    expect(navs).toEqual(['/plan', '/stats'])
  })

  it('shows no install tip once Sky is installed', async () => {
    vi.stubGlobal('matchMedia', query => ({ matches: query === '(display-mode: standalone)' }))
    await renderSettings()
    expect(within(container).queryByText('Tip')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('resetting everything asks first, then clears the profile, confirms and goes home', async () => {
    setS(s => {
      s.displayName = 'Mine'
      s.workouts = [{ id: 'w1', date: '2026-11-01', entries: [] }]
    })
    await renderSettings()
    await act(async () => { rowByTitle('Reset everything').click() })
    const sheet = useUI.getState().sheets.at(-1)
    expect(sheet).toBeTruthy()
    const withinSheet = await renderSheet(sheet)
    expect(withinSheet.getByRole('heading', { name: 'Reset everything?' })).toBeTruthy()
    expect(useStore.getState().S.displayName).toBe('Mine')
    await act(async () => { withinSheet.getByRole('button', { name: 'Delete everything' }).click() })
    const S = useStore.getState().S
    expect(S.displayName).toBeNull()
    expect(S.workouts).toEqual([])
    expect(useUI.getState().toastMsg).toBe('All data reset')
    expect(navs).toEqual(['/home'])
  })
})

describe('Reset everything', () => {
  const ask = async () => {
    await renderSettings()
    await act(async () => { rowByTitle('Reset everything').click() })
    return renderSheet(useUI.getState().sheets.at(-1))
  }
  const trained = s => { s.workouts = [{ id: 'w1', date: '2026-11-01', entries: [] }]; s.lastExport = null }

  it('says there is no backup, saves one first, then asks again with the new date', async () => {
    setS(trained)
    const sheet = await ask()
    expect(sheet.getByText(/No backup yet\./)).toBeTruthy()
    useUI.setState({ sheets: [] })
    await act(async () => { sheet.getByRole('button', { name: 'Back up first' }).click() })
    expect(mocks.saveJsonFile).toHaveBeenCalledOnce()
    expect(useStore.getState().S.workouts).toHaveLength(1)
    const again = await renderSheet(useUI.getState().sheets.at(-1))
    expect(again.getByText(/Last backup today\./)).toBeTruthy()
    expect(again.queryByRole('button', { name: 'Back up first' })).toBeNull()
  })

  it('does not ask again when the backup was not saved', async () => {
    setS(trained)
    mocks.saveJsonFile.mockResolvedValueOnce('cancelled')
    const sheet = await ask()
    useUI.setState({ sheets: [] })
    await act(async () => { sheet.getByRole('button', { name: 'Back up first' }).click() })
    expect(useUI.getState().sheets).toEqual([])
  })

  it('offers no backup when there is nothing to save', async () => {
    const sheet = await ask()
    expect(sheet.queryByRole('button', { name: 'Back up first' })).toBeNull()
    expect(sheet.queryByText(/No backup yet/)).toBeNull()
  })

  it('names a running workout and stops its rest', async () => {
    setS(s => { trained(s); s.active = { id: 'a', date: '2026-11-18', unit: 'kg', cur: 0, entries: [] } })
    useUI.getState().startRest(90, () => false)
    const sheet = await ask()
    expect(sheet.getByText(/The workout you have running is deleted too\./)).toBeTruthy()
    await act(async () => { sheet.getByRole('button', { name: 'Delete everything' }).click() })
    expect(useUI.getState().timer).toBeNull()
    expect(localStorage.getItem('sky_rest')).toBeNull()
  })
})

describe('Settings effort help', () => {
  it('opens the RIR/RPE table with every row', async () => {
    await renderSettings()
    await act(async () => { within(container).getByRole('button', { name: 'What are RIR and RPE?' }).click() })
    const sheet = useUI.getState().sheets.at(-1)
    expect(sheet).toBeTruthy()
    const withinSheet = await renderSheet(sheet)
    expect(withinSheet.getByRole('heading', { name: 'Effort per set' })).toBeTruthy()
    expect(withinSheet.getByText('Nothing left, went to failure')).toBeTruthy()
    expect(withinSheet.getByText('Two more reps')).toBeTruthy()
    expect(withinSheet.getByText('Easy, like a warm-up')).toBeTruthy()
  })
})

describe('Settings install tip on the web build', () => {
  it('shows the Tip section', async () => {
    await renderSettings()
    expect(within(container).getByRole('heading', { name: 'Tip' })).toBeTruthy()
    expect(container.textContent).toMatch(/Add to Home screen|In Safari: Share → Add to Home Screen/)
  })

  it('names the Chrome menu on Android', async () => {
    const ua = window.navigator.userAgent
    Object.defineProperty(window.navigator, 'userAgent', { value: ua.replace(/[^)]*$/, 'Android 14') || 'Android', configurable: true })
    try {
      await renderSettings()
      expect(within(container).getByText(/In Chrome: ⋮ menu → Add to Home screen/)).toBeTruthy()
    } finally {
      Object.defineProperty(window.navigator, 'userAgent', { value: ua, configurable: true })
    }
  })
})

describe('Settings file pickers', () => {
  const fileInputByAccept = needle => [...container.querySelectorAll('input[type="file"]')]
    .find(el => (el.getAttribute('accept') || '').includes(needle))

  it('the Restore a backup row opens the backup file picker', async () => {
    await renderSettings()
    const input = fileInputByAccept('.json')
    let clicks = 0
    input.addEventListener('click', () => { clicks++ })
    await act(async () => { rowByTitle('Restore a backup').click() })
    expect(clicks).toBe(1)
  })

  it('the Import from another app row opens its file picker', async () => {
    await renderSettings()
    const input = fileInputByAccept('.csv')
    let clicks = 0
    input.addEventListener('click', () => { clicks++ })
    await act(async () => { rowByTitle('Import from another app').click() })
    expect(clicks).toBe(1)
  })

  it('choosing no backup file reads nothing and opens no sheet', async () => {
    await renderSettings()
    const input = fileInputByAccept('.json')
    Object.defineProperty(input, 'files', { value: [], configurable: true })
    await act(async () => { fireEvent.change(input) })
    expect(mocks.readTextFile).not.toHaveBeenCalled()
    expect(useUI.getState().sheets).toEqual([])
  })

  const fileWithText = text => {
    const bytes = new TextEncoder().encode(text)
    let sent = false
    return {
      size: bytes.byteLength,
      stream: () => new ReadableStream({
        pull(controller) {
          if (sent) controller.close()
          else { sent = true; controller.enqueue(bytes) }
        },
      }),
    }
  }

  it('choosing a file for import from another app opens its preview', async () => {
    await renderSettings()
    const input = fileInputByAccept('.csv')
    Object.defineProperty(input, 'files', {
      value: [fileWithText('Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5')],
      configurable: true,
    })
    await act(async () => { fireEvent.change(input) })
    await vi.waitFor(() => expect(useUI.getState().sheets.at(-1)?.label).toBe('Import preview'))
    const sheet = useUI.getState().sheets.at(-1)
    const withinSheet = await renderSheet(sheet)
    expect(withinSheet.getByRole('heading', { name: 'Import history' })).toBeTruthy()
  })

  it('choosing no file for import from another app stays quiet', async () => {
    await renderSettings()
    useUI.setState({ toastMsg: '' })
    const input = fileInputByAccept('.csv')
    Object.defineProperty(input, 'files', { value: [], configurable: true })
    await act(async () => { fireEvent.change(input) })
    expect(useUI.getState().sheets).toEqual([])
    expect(useUI.getState().toastMsg).toBe('')
  })
})

describe('Settings rows that open a sheet or load a plan', () => {
  const tapRow = async title => {
    await renderSettings()
    await act(async () => { rowByTitle(title).click() })
  }
  const openedSheet = () => renderSheet(useUI.getState().sheets.at(-1))
  const routineNames = () => useStore.getState().S.routines.map(r => r.name)

  it.each([
    ['Sex', 'Sex'],
    ['Birth year', 'Birth year'],
  ])('tapping %s opens its sheet', async (row, heading) => {
    await tapRow(row)
    expect((await openedSheet()).getByRole('heading', { name: heading })).toBeTruthy()
  })

  it.each([
    ['Load starter plan', ['Push Day', 'Pull Day', 'Leg Day']],
    ['Load 5-day hypertrophy plan', ['Upper', 'Lower', 'Push', 'Pull', 'Legs']],
  ])('tapping %s adds its routines to the Profile', async (row, names) => {
    await tapRow(row)
    expect(routineNames()).toEqual(names)
  })
})
