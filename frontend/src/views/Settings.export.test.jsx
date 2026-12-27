// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act } from 'react'
import { fireEvent, within } from '@testing-library/react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const saveJsonFile = vi.fn(async (_name, _json) => 'downloaded')
const readTextFile = vi.fn()
vi.mock('../platform/json-file.ts', () => ({ saveJsonFile, readTextFile }))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../platform/wakelock.ts', () => ({ wakeLockSupported: () => true }))

const { default: Settings } = await import('./Settings.tsx')
const { useStore } = await import('../store/useStore.ts')
const { useUI } = await import('../store/useUI.ts')
const { DEF, normalizeState } = await import('../lib/profile/index.ts')

let container
let root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useUI.setState({ sheets: [], toastMsg: '' })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => { root.unmount() })
  container.remove()
})

async function chooseBackup(json) {
  readTextFile.mockResolvedValueOnce(json)
  const input = container.querySelector('input[type="file"]')
  Object.defineProperty(input, 'files', { value: [{ name: 'sky-backup.json' }], configurable: true })
  await act(async () => { fireEvent.change(input) })
}

describe('Backup export', () => {
  it('writes the stored key names, so an older Sky and Restore read the file', async () => {
    useStore.getState().replaceState({
      ...structuredClone(DEF),
      workouts: [{ id: 'w1', date: '2026-11-01', start: 1, end: 2, name: 'Push', entries: [{ id: 'a', sets: [{ weight: 50, r: 5, done: true }] }] }],
      bodyweight: [{ date: '2026-11-01', weight: 80 }],
    })
    await act(async () => { root.render(<Settings />) })
    const button = within(container).getAllByRole('button', { name: 'Back up now' })[0]
    await act(async () => { button.click() })
    expect(saveJsonFile).toHaveBeenCalledOnce()
    const file = JSON.parse(saveJsonFile.mock.calls[0][1])
    expect(file.workouts[0].d).toBe('2026-11-01')
    expect(file.workouts[0].entries[0].sets[0].w).toBe(50)
    expect(file.bodyweight[0]).toMatchObject({ d: '2026-11-01', w: 80 })
    expect(file.workouts[0]).not.toHaveProperty('date')
    expect(file.workouts[0].entries[0].sets[0]).not.toHaveProperty('weight')
    expect(file.bodyweight[0]).not.toHaveProperty('date')
    expect(file.bodyweight[0]).not.toHaveProperty('weight')
    expect(normalizeState(file, Date.now()).workouts[0].date).toBe('2026-11-01')
  })

  it('downloads the golden current-version backup, with its own save time', async () => {
    const golden = name => JSON.parse(readFileSync(join(import.meta.dirname, '../lib/profile/fixtures', name), 'utf8'))
    const before = Date.now()
    useStore.getState().replaceState(golden('profile.json'))
    await act(async () => { root.render(<Settings />) })
    const button = within(container).getAllByRole('button', { name: 'Back up now' })[0]
    await act(async () => { button.click() })

    const file = JSON.parse(saveJsonFile.mock.calls.at(-1)[1])
    expect(file).toEqual({ ...golden(`backup-v${DEF.schemaVersion}.json`), _ts: expect.any(Number), lastExport: expect.any(Number) })
    expect(file.lastExport).toBe(useStore.getState().S.lastExport)
    expect(file._ts).toBeGreaterThanOrEqual(before)
  })

  it('exports a backup from the failing-copy line', async () => {
    useStore.getState().replaceState(structuredClone(DEF))
    useStore.setState({ storageHealth: 'degraded' })
    await act(async () => { root.render(<Settings />) })
    saveJsonFile.mockClear()
    await act(async () => { within(container).getByRole('button', { name: /A saved copy is failing/ }).click() })
    expect(saveJsonFile).toHaveBeenCalledOnce()
    useStore.setState({ storageHealth: 'ok' })
  })

  it('stamps the last-export time and confirms once the file is saved', async () => {
    useStore.getState().replaceState(structuredClone(DEF))
    await act(async () => { root.render(<Settings />) })
    const button = within(container).getAllByRole('button', { name: 'Back up now' })[0]
    const before = Date.now()
    await act(async () => { button.click() })
    const after = Date.now()

    expect(saveJsonFile.mock.calls.at(-1)[0]).toMatch(/^sky-backup-\d{4}-\d{2}-\d{2}\.json$/)
    const S = useStore.getState().S
    expect(S.lastExport).toBeGreaterThanOrEqual(before)
    expect(S.lastExport).toBeLessThanOrEqual(after)
    expect(useUI.getState().toastMsg).toBe('Backup saved')
  })

  it.each([
    ['says so when saving the backup fails', 'failed', 'Couldn’t share the file. Try again.'],
    ['stays silent when the lifter cancels the share', 'cancelled', ''],
  ])('%s, and stamps nothing', async (_, outcome, message) => {
    saveJsonFile.mockResolvedValueOnce(outcome)
    useStore.getState().replaceState(structuredClone(DEF))
    await act(async () => { root.render(<Settings />) })
    const button = within(container).getAllByRole('button', { name: 'Back up now' })[0]
    await act(async () => { button.click() })

    expect(useStore.getState().S.lastExport).toBeNull()
    expect(useUI.getState().toastMsg).toBe(message)
  })
})

describe('Backup export from the large button', () => {
  it('saves the backup, after which only the row is left', async () => {
    useStore.getState().replaceState({ ...structuredClone(DEF), bodyweight: [{ date: '2026-11-01', weight: 80 }] })
    await act(async () => { root.render(<Settings />) })
    saveJsonFile.mockClear()
    const buttons = () => within(container).getAllByRole('button', { name: 'Back up now' })
    expect(buttons()).toHaveLength(2)
    await act(async () => { buttons()[1].click() })
    expect(saveJsonFile).toHaveBeenCalledOnce()
    expect(buttons()).toHaveLength(1)
  })
})

describe('Backup import', () => {
  it('opens the file picker only when no workout is running', async () => {
    useStore.getState().replaceState(structuredClone(DEF))
    await act(async () => { root.render(<Settings />) })
    const opened = vi.spyOn(container.querySelector('input[type="file"]'), 'click').mockImplementation(() => {})
    const restore = () => act(async () => { within(container).getByRole('button', { name: 'Restore a backup' }).click() })
    await restore()
    expect(opened).toHaveBeenCalledOnce()

    await act(async () => { useStore.getState().act({ type: 'begin', routineId: null, bw: null }) })
    await restore()
    expect(opened).toHaveBeenCalledOnce()
    expect(useUI.getState().toastMsg).toBe('Finish or discard the workout in progress to restore a backup.')
  })

  it('prepares before the confirm sheet, shows the skipped count, and commits only on confirm', async () => {
    useStore.getState().replaceState({ ...structuredClone(DEF), displayName: 'Mine' })
    await act(async () => { root.render(<Settings />) })
    await chooseBackup(JSON.stringify({
      schemaVersion: DEF.schemaVersion,
      displayName: 'From file',
      workouts: [],
      routines: [],
      customEx: [null],
      bodyweight: [null],
    }))

    expect(useStore.getState().S.displayName).toBe('Mine')
    const sheet = useUI.getState().sheets.at(-1)
    expect(sheet).toBeTruthy()
    const sheetContainer = document.createElement('div')
    document.body.appendChild(sheetContainer)
    const sheetRoot = createRoot(sheetContainer)
    await act(async () => { sheetRoot.render(sheet.render(() => {})) })
    expect(within(sheetContainer).getByText(/2 damaged records will be skipped/)).toBeTruthy()
    const confirm = within(sheetContainer).getByRole('button', { name: 'Restore' })
    await act(async () => { confirm.click() })

    const S = useStore.getState().S
    expect(S.displayName).toBe('From file')
    expect(S.customEx).toEqual([])
    expect(S.bodyweight).toEqual([])
    expect(useUI.getState().toastMsg).toBe('Backup restored (2 skipped)')
    await act(async () => { sheetRoot.unmount() })
    sheetContainer.remove()
  })

  it('a clean backup asks without a skipped-records warning and commits on confirm', async () => {
    useStore.getState().replaceState({ ...structuredClone(DEF), displayName: 'Mine' })
    await act(async () => { root.render(<Settings />) })
    await chooseBackup(JSON.stringify({
      schemaVersion: DEF.schemaVersion,
      displayName: 'From file',
      workouts: [],
      routines: [],
      customEx: [],
      bodyweight: [],
    }))

    const sheet = useUI.getState().sheets.at(-1)
    expect(sheet).toBeTruthy()
    const sheetContainer = document.createElement('div')
    document.body.appendChild(sheetContainer)
    const sheetRoot = createRoot(sheetContainer)
    await act(async () => { sheetRoot.render(sheet.render(() => {})) })
    expect(within(sheetContainer).getByText('This replaces all current data with the backup file.')).toBeTruthy()
    expect(within(sheetContainer).queryByText(/damaged records/)).toBeNull()
    await act(async () => { within(sheetContainer).getByRole('button', { name: 'Restore' }).click() })

    expect(useStore.getState().S.displayName).toBe('From file')
    await act(async () => { sheetRoot.unmount() })
    sheetContainer.remove()
  })

  it('reports a shapeless file before the confirm sheet and changes nothing', async () => {
    useStore.getState().replaceState({ ...structuredClone(DEF), displayName: 'Mine' })
    await act(async () => { root.render(<Settings />) })
    await chooseBackup('{}')

    expect(useUI.getState().sheets).toEqual([])
    expect(useUI.getState().toastMsg).toBe('Restore failed: not a Sky backup')
    expect(useStore.getState().S.displayName).toBe('Mine')
  })
  it('says a file that is not JSON is not a backup, without the parser’s own words', async () => {
    await act(async () => { root.render(<Settings />) })
    await chooseBackup('{oops')

    expect(useUI.getState().toastMsg).toBe('Restore failed: not a Sky backup')
  })
})
