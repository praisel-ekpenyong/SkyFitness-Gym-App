// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { fireEvent, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const saveJsonFile = vi.fn(async () => 'downloaded')
const readTextFile = vi.fn()
const printPlan = vi.fn()
vi.mock('../platform/json-file.ts', () => ({ saveJsonFile, readTextFile }))
vi.mock('../platform/print-plan.ts', () => ({ printPlan }))

const { planToolsSheet, planImportSheet, loadStarterPlan, loadHypertrophyPlan } = await import('./plan-tools.tsx')
const { useStore } = await import('../store/useStore.ts')
const { seedProfile } = await import('../test/seed-profile.js')
const { useUI } = await import('../store/useUI.ts')
const { DEF } = await import('../lib/profile/index.ts')
const { buildPlanBundle } = await import('../lib/plan-share.ts')
const { default: Modals } = await import('../components/Modals.tsx')
const { setNav } = await import('../platform/nav.ts')

let container
let root
let navigated

const screen = () => within(container)
const pushRoutine = { id: 'r-push', name: 'Push Day', icon: 'barbell', ex: [{ id: '0025', sets: 3, reps: 8, weight: 60, rowId: 'row-1' }] }

const open = async opener => {
  await act(async () => { root.render(<Modals />) })
  await act(async () => { opener() })
}

const seedRoutines = routines => seedProfile(s => { s.routines = routines })

const chooseFile = async files => {
  const input = container.querySelector('input[type="file"]')
  Object.defineProperty(input, 'files', { value: files, configurable: true })
  await act(async () => { fireEvent.change(input) })
}

beforeAll(async () => {
  await import('../lib/body-paths.js')
})

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
  navigated = []
  setNav(dest => { navigated.push(dest) })
  vi.clearAllMocks()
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
})

describe('loading a starter plan', () => {
  it('loadStarterPlan adds the three starter routines on Mon/Wed/Fri and toasts', () => {
    loadStarterPlan()

    const S = useStore.getState().S
    expect(S.routines.map(r => r.name)).toEqual(['Push Day', 'Pull Day', 'Leg Day'])
    const nameOn = day => S.routines.find(r => r.id === S.week[day])?.name
    expect([nameOn(1), nameOn(3), nameOn(5)]).toEqual(['Push Day', 'Pull Day', 'Leg Day'])
    expect(useUI.getState().toastMsg).toBe('Starter plan loaded: Mon Push · Wed Pull · Fri Legs')
  })

  it('loadHypertrophyPlan adds five routines on five days and toasts', () => {
    loadHypertrophyPlan()

    const S = useStore.getState().S
    expect(S.routines).toHaveLength(5)
    expect(Object.keys(S.week)).toHaveLength(5)
    expect(S.routines.flatMap(r => r.ex).every(e => e.id)).toBe(true)
    expect(useUI.getState().toastMsg).toBe('5-day plan loaded: Mon Upper · Tue Lower · Thu Push · Fri Pull · Sat Legs')
  })

  describe('over routines the lifter already has', () => {
    const plans = [
      { plan: 'starter', load: loadStarterPlan, title: 'Load the starter plan?', names: ['Push Day', 'Pull Day', 'Leg Day'], days: 'Monday, Wednesday and Friday' },
      { plan: '5-day', load: loadHypertrophyPlan, title: 'Load the 5-day plan?', names: ['Upper', 'Lower', 'Push', 'Pull', 'Legs'], days: 'Monday, Tuesday, Thursday, Friday and Saturday' },
    ]
    const seedPlan = () => seedProfile(s => { s.routines = [pushRoutine]; s.week = { 1: 'r-push' } })

    it.each(plans)('the $plan plan says what it adds and which days it takes, and Cancel changes nothing', async ({ load, title, names, days }) => {
      seedPlan()
      await open(load)

      const ask = screen().getByRole('alertdialog', { name: title })
      for (const name of names) expect(ask.textContent).toContain(name)
      expect(ask.textContent).toContain(days)
      fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }))

      const S = useStore.getState().S
      expect(S.routines.map(r => r.id)).toEqual(['r-push'])
      expect(S.week).toEqual({ 1: 'r-push' })
      expect(useUI.getState().toastMsg).toBe('')
    })

    it.each(plans)('the $plan plan loads next to them once confirmed', async ({ load, title, names }) => {
      seedPlan()
      await open(load)
      fireEvent.click(within(screen().getByRole('alertdialog', { name: title })).getByRole('button', { name: 'Load plan' }))

      const S = useStore.getState().S
      expect(S.routines.map(r => r.name)).toEqual(['Push Day', ...names])
      expect(S.week[1]).toBe(S.routines[1].id)
      expect(useUI.getState().toastMsg).toMatch(/plan loaded/)
    })
    it.each(plans)('the $plan plan adds nothing when its routines are already here, and says so', async ({ load, title, names }) => {
      load()
      const before = useStore.getState().S.routines.map(r => r.id)
      seedProfile(s => { s.week = {} })
      await open(load)
      const ask = screen().getByRole('alertdialog', { name: title })
      expect(ask.textContent).toContain('You already have these routines, so nothing is added.')
      fireEvent.click(within(ask).getByRole('button', { name: 'Load plan' }))
      const S = useStore.getState().S
      expect(S.routines.map(r => r.id)).toEqual(before)
      expect(Object.keys(S.week)).toHaveLength(names.length)
    })

    it.each(plans)('the $plan plan says it adds only what is missing', async ({ load, title }) => {
      load()
      seedProfile(s => { s.routines = s.routines.slice(1) })
      await open(load)
      expect(screen().getByRole('alertdialog', { name: title }).textContent).toContain('This adds the ones you don’t have')
    })
  })
})

describe('a refused plan import', () => {
  it('keeps the sheet open and says so', async () => {
    const bundle = { ...buildPlanBundle({ ...JSON.parse(JSON.stringify(DEF)), routines: [pushRoutine] }, 'Friend Plan'), week: { 1: 'no-such-routine' }, routineCount: 1, exerciseCount: 1, scheduledDays: 1, dropped: 0 }
    await open(() => planImportSheet(bundle))

    fireEvent.click(screen().getByRole('button', { name: 'Add to my plan' }))

    expect(useUI.getState().sheets).toHaveLength(1)
    expect(useUI.getState().toastMsg).toBe('That didn’t save. Try again.')
    expect(navigated).toEqual([])
  })
})

describe('PlanTools sheet', () => {
  it('disables Export and Print and explains why when no routine has an exercise', async () => {
    seedRoutines([{ id: 'r-empty', name: 'Empty Day', ex: [] }])
    await open(planToolsSheet)

    expect(screen().getByRole('heading', { name: 'Share your plan' })).toBeTruthy()
    expect(screen().getByRole('button', { name: 'Export plan file' }).disabled).toBe(true)
    expect(screen().getByRole('button', { name: 'Print / Save as PDF' }).disabled).toBe(true)
    expect(container.textContent).toContain('Add an exercise to a routine first. An empty plan has nothing to share.')
  })

  it('enables Export and Print once any routine has an exercise, and drops the note', async () => {
    seedRoutines([{ id: 'r-empty', name: 'Empty Day', ex: [] }, pushRoutine])
    await open(planToolsSheet)

    expect(screen().getByRole('button', { name: 'Export plan file' }).disabled).toBe(false)
    expect(screen().getByRole('button', { name: 'Print / Save as PDF' }).disabled).toBe(false)
    expect(container.textContent).not.toContain('Add an exercise to a routine first')
    expect(container.textContent).toContain('Send your routines to a friend, or put your week on paper.')
    expect(container.textContent).toContain('A small file a friend can import into their own Sky. It holds your routines, not your workouts or weigh-ins.')
    expect(container.textContent).toContain('A printout that never splits an exercise across two pages.')
    expect(screen().getByRole('heading', { name: 'Got a plan from a friend?' })).toBeTruthy()
  })

  it('exports the plan file, closes and toasts when the save downloads', async () => {
    seedRoutines([pushRoutine])
    await open(planToolsSheet)

    await act(async () => { fireEvent.click(screen().getByRole('button', { name: 'Export plan file' })) })

    expect(saveJsonFile).toHaveBeenCalledOnce()
    const [name, json] = saveJsonFile.mock.calls[0]
    expect(name).toMatch(/^sky-plan-\d{4}-\d{2}-\d{2}\.json$/)
    expect(JSON.parse(json).sky_plan).toBe(1)
    expect(json).toContain('Push Day')
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('Plan file saved. You can send it to a friend.')
  })

  it('closes without the saved toast when the save is shared instead of downloaded', async () => {
    saveJsonFile.mockResolvedValue('shared')
    seedRoutines([pushRoutine])
    await open(planToolsSheet)

    await act(async () => { fireEvent.click(screen().getByRole('button', { name: 'Export plan file' })) })

    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('')
  })

  it('stays open and says so when sharing the plan fails', async () => {
    saveJsonFile.mockResolvedValue('failed')
    seedRoutines([pushRoutine])
    await open(planToolsSheet)

    await act(async () => { fireEvent.click(screen().getByRole('button', { name: 'Export plan file' })) })

    expect(useUI.getState().sheets).toHaveLength(1)
    expect(useUI.getState().toastMsg).toBe('Couldn’t share the file. Try again.')
  })

  it('says nothing when the lifter cancels sharing the plan', async () => {
    saveJsonFile.mockResolvedValue('cancelled')
    seedRoutines([pushRoutine])
    await open(planToolsSheet)

    await act(async () => { fireEvent.click(screen().getByRole('button', { name: 'Export plan file' })) })

    expect(useUI.getState().toastMsg).toBe('')
  })

  it('closes and sends the current plan to print from the Print button', async () => {
    seedRoutines([pushRoutine])
    await open(planToolsSheet)
    fireEvent.click(screen().getByRole('button', { name: 'Print / Save as PDF' }))

    expect(printPlan).toHaveBeenCalledOnce()
    expect(printPlan.mock.calls[0][0].routines.map(r => r.name)).toEqual(['Push Day'])
    expect(printPlan.mock.calls[0][1]).toBe('')
    expect(useUI.getState().sheets).toHaveLength(0)
  })

  it('opens the system picker from the Import button', async () => {
    await open(planToolsSheet)
    const input = container.querySelector('input[type="file"]')
    const clicked = vi.fn()
    input.click = clicked

    fireEvent.click(screen().getByRole('button', { name: 'Import a plan file' }))

    expect(clicked).toHaveBeenCalledOnce()
  })

  it('ignores a cancelled picker with no file chosen', async () => {
    await open(planToolsSheet)

    await chooseFile([])

    expect(readTextFile).not.toHaveBeenCalled()
    expect(screen().getByRole('heading', { name: 'Share your plan' })).toBeTruthy()
  })

  it('reads a picked plan file and opens the import sheet for it', async () => {
    const bundle = buildPlanBundle({ ...JSON.parse(JSON.stringify(DEF)), routines: [{ ...pushRoutine, ex: [...pushRoutine.ex, { id: 'no-such-exercise', sets: 1, reps: 1, rowId: 'row-2' }] }] }, 'Friend Plan')
    readTextFile.mockResolvedValue(JSON.stringify(bundle))
    await open(planToolsSheet)

    await chooseFile([{ name: 'friend-plan.json' }])

    expect(screen().getByRole('heading', { name: 'Import “Friend Plan”' })).toBeTruthy()
    expect(container.textContent).toContain('1 routine · 1 exercise')
    expect(container.textContent).toContain('1 item in the file couldn’t be used and was left out.')
    expect(useUI.getState().sheets).toHaveLength(1)
  })

  it('toasts the failure and stays on the share sheet when the picked file cannot be read', async () => {
    readTextFile.mockRejectedValue(new Error('boom'))
    await open(planToolsSheet)

    await chooseFile([{ name: 'broken.json' }])

    expect(useUI.getState().toastMsg).toBe('Import failed: boom')
    expect(screen().getByRole('heading', { name: 'Share your plan' })).toBeTruthy()
  })

  it('says a file that is not JSON is not a plan file', async () => {
    readTextFile.mockResolvedValue('{oops')
    await open(planToolsSheet)

    await chooseFile([{ name: 'notes.json' }])

    expect(useUI.getState().toastMsg).toBe('Import failed: this isn’t a Sky plan file')
  })
})

describe('PlanImport sheet', () => {
  const bundle = overrides => ({
    name: 'PPL',
    unit: 'kg',
    routineCount: 1,
    exerciseCount: 1,
    scheduledDays: 1,
    dropped: 1,
    routines: [{ id: 'file-r1', name: 'Imported Push', icon: 'barbell', ex: [{ id: '0025', sets: 3, reps: 8, weight: 60 }] }],
    week: { 1: 'file-r1', 3: 'file-r1' },
    customEx: [],
    ...overrides,
  })

  it('names the plan and uses the singular forms for one routine, one day and one dropped exercise', async () => {
    await open(() => planImportSheet(bundle()))

    expect(screen().getByRole('heading', { name: 'Import “PPL”' })).toBeTruthy()
    expect(container.textContent).toContain('1 routine · 1 exercise · scheduled on 1 day')
    expect(container.textContent).not.toContain('scheduled on 1 days')
    expect(container.textContent).toContain('These are added as new routines. Nothing you already have is changed.')
    expect(container.textContent).toContain('1 item in the file couldn’t be used and was left out.')
    expect(screen().getByText('Use this week schedule')).toBeTruthy()
    expect(container.textContent).toContain('Replaces your current week schedule.')
    expect(screen().getByRole('switch', { name: 'Use this week schedule' }).getAttribute('aria-checked')).toBe('false')
  })

  it('falls back to “Import this plan”, uses plurals, and offers no schedule switch or warning when none apply', async () => {
    await open(() => planImportSheet(bundle({ name: '', routineCount: 3, exerciseCount: 12, scheduledDays: 0, dropped: 0 })))

    expect(screen().getByRole('heading', { name: 'Import this plan' })).toBeTruthy()
    expect(screen().getByText('3 routines · 12 exercises')).toBeTruthy()
    expect(container.textContent).not.toContain('scheduled on')
    expect(container.textContent).not.toContain('was left out')
    expect(screen().queryByRole('switch', { name: 'Use this week schedule' })).toBeNull()
  })

  it('uses the plural day form for several scheduled days', async () => {
    await open(() => planImportSheet(bundle({ scheduledDays: 2, dropped: 2 })))

    expect(container.textContent).toContain('scheduled on 2 days')
    expect(container.textContent).toContain('2 items in the file couldn’t be used and were left out.')
  })

  it('adds the routines without touching the week when the schedule switch stays off', async () => {
    seedProfile(s => { s.week = { 1: 'existing-routine' } })
    await open(() => planImportSheet(bundle({ scheduledDays: 2 })))
    fireEvent.click(screen().getByRole('button', { name: 'Add to my plan' }))

    const S = useStore.getState().S
    expect(S.routines.map(r => r.name)).toEqual(['Imported Push'])
    expect(S.week).toEqual({ 1: 'existing-routine' })
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('Added 1 routine to your plan')
    expect(navigated).toEqual(['/plan'])
  })

  it('replaces the week with the file schedule when the switch is on', async () => {
    seedProfile(s => { s.week = { 1: 'existing-routine', 5: 'existing-routine' } })
    await open(() => planImportSheet(bundle({ scheduledDays: 2 })))

    const scheduleSwitch = screen().getByRole('switch', { name: 'Use this week schedule' })
    fireEvent.click(scheduleSwitch)
    expect(scheduleSwitch.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen().getByRole('button', { name: 'Add to my plan' }))

    const S = useStore.getState().S
    const importedId = S.routines.find(r => r.name === 'Imported Push').id
    expect(S.week).toEqual({ 1: importedId, 3: importedId })
    expect(navigated).toEqual(['/plan'])
  })

  it('Cancel closes the import sheet and changes nothing', async () => {
    await open(() => planImportSheet(bundle()))
    fireEvent.click(screen().getByRole('button', { name: 'Cancel' }))

    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useStore.getState().S.routines).toEqual([])
    expect(navigated).toEqual([])
  })
})
