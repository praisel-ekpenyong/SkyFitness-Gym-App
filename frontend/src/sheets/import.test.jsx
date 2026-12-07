// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, within } from '@testing-library/dom'
import { DEF } from '../lib/profile/index.js'
import { catalogueOf } from '../lib/catalogue.js'
import { mergeImport, parseWorkoutCSV } from '../lib/import-csv.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { importFromApp } from './import.jsx'

let container
let root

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

const renderSheet = async sheet => {
  await act(async () => { root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))) })
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.getState().replaceState({ ...DEF, workouts: [], bodyweight: [] })
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  container?.remove()
  root = null
  container = null
})

describe('import file preview flow', () => {
  it('cancels a partial Apple Health read without changing Profile', async () => {
    const bytes = new TextEncoder().encode(
      '<HealthData><Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-01-05 08:00:00 +0000" value="80"/>'
    )
    let cancelled = false
    const file = {
      size: bytes.byteLength + 1,
      stream: () => new ReadableStream({
        start(stream) { stream.enqueue(bytes) },
        cancel() { cancelled = true },
      }),
    }
    const before = useStore.getState().S
    const pending = importFromApp(file)
    const sheet = useUI.getState().sheets.at(-1)
    await renderSheet(sheet)
    expect(Number(within(container).getByRole('progressbar', { name: 'File read progress' }).value))
      .toBe(bytes.byteLength)
    fireEvent.click(within(container).getByRole('button', { name: 'Cancel import' }))
    await act(async () => { await pending })

    expect(cancelled).toBe(true)
    expect(useStore.getState().S).toBe(before)
    expect(useUI.getState().toastMsg).toBe('Import cancelled')
    expect(useUI.getState().sheets).toEqual([])
  })

  it('does not change Profile until the successful parse is explicitly confirmed', async () => {
    const before = useStore.getState().S
    const pending = importFromApp(fileWithText('Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5'))
    await act(async () => { await pending })
    expect(useStore.getState().S).toBe(before)

    const sheet = useUI.getState().sheets.at(-1)
    await renderSheet(sheet)
    fireEvent.click(within(container).getByRole('button', { name: 'Import' }))

    expect(useStore.getState().S.workouts).toHaveLength(1)
    expect(useStore.getState().S.workouts[0].entries[0].sets[0]).toMatchObject({ w: 80, r: 5 })
  })

  it('previews the number of duplicate Workouts that will be skipped', async () => {
    const text = 'Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5'
    const existing = { ...useStore.getState().S, workouts: [], customEx: [] }
    mergeImport(existing, parseWorkoutCSV(text, catalogueOf(existing.customEx), { unit: existing.unit }))
    useStore.getState().replaceState(existing)

    await act(async () => { await importFromApp(fileWithText(text)) })

    const sheet = useUI.getState().sheets.at(-1)
    await renderSheet(sheet)
    expect(within(container).getByRole('status').textContent)
      .toBe('1 duplicate Workout will be skipped.')
  })

  it('reports a parse failure and discards records parsed before it', async () => {
    const before = useStore.getState().S
    const file = fileWithText(
      '<HealthData><Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-01-05 08:00:00 +0000" value="80"/>'
    )

    await act(async () => { await importFromApp(file) })

    expect(useStore.getState().S).toBe(before)
    expect(useUI.getState().toastMsg).toBe('Could not read that file')
    expect(useUI.getState().sheets).toEqual([])
  })
})
