// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, within } from '@testing-library/dom'
import { DEF } from '../lib/profile/index.ts'
import { catalogueOf } from '../lib/catalogue.ts'
import { mergeImport, parseImport } from '../lib/import-csv.ts'
import { useStore } from '../store/useStore.ts'
import { seedProfile } from '../test/seed-profile.js'
import { useUI } from '../store/useUI.ts'
import { importFromApp } from './import.tsx'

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

const choose = async (text, onDone) => {
  await act(async () => { await importFromApp(fileWithText(text), onDone) })
}

const preview = async (text, onDone) => {
  await choose(text, onDone)
  await renderSheet(useUI.getState().sheets.at(-1))
}

const alreadyImported = text => {
  const existing = { ...useStore.getState().S, workouts: [], customEx: [], bodyweight: [] }
  mergeImport(existing, parseImport(text, catalogueOf(existing.customEx), { unit: existing.unit }))
  useStore.getState().replaceState(existing)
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
    const bar = within(container).getByRole('progressbar', { name: 'File read progress' })
    expect(Number(bar.value)).toBe(bytes.byteLength)
    expect(bar.getAttribute('max')).toBe(String(bytes.byteLength + 1))
    expect(sheet.locked).toBe(true)
    expect(sheet.label).toBe('Reading import')
    expect(within(container).getByRole('heading', { name: 'Reading import' })).toBeTruthy()
    expect(within(container).getByText(`${bytes.byteLength} of ${bytes.byteLength + 1} bytes read`)).toBeTruthy()
    fireEvent.click(within(container).getByRole('button', { name: 'Cancel import' }))
    await act(async () => { await pending })

    expect(cancelled).toBe(true)
    expect(useStore.getState().S).toBe(before)
    expect(useUI.getState().toastMsg).toBe('Import cancelled')
    expect(useUI.getState().sheets).toEqual([])
  })

  it('shows a bar with a maximum of 1 while an empty file is read', async () => {
    const file = {
      size: 0,
      stream: () => new ReadableStream({
        pull(controller) { controller.close() },
      }),
    }
    const pending = importFromApp(file)
    await renderSheet(useUI.getState().sheets.at(-1))

    const bar = within(container).getByRole('progressbar', { name: 'File read progress' })
    expect(Number(bar.value)).toBe(0)
    expect(bar.getAttribute('max')).toBe('1')
    expect(within(container).getByText('0 of 0 bytes read')).toBeTruthy()

    await act(async () => { await pending })
    expect(useUI.getState().toastMsg).toBe('That file is empty')
    expect(useUI.getState().toastStays, 'it waits for the lifter to close it').toBe(true)
  })

  it('advances the progress bar as more of the file is read', async () => {
    const first = new TextEncoder().encode('Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5')
    const second = new TextEncoder().encode('\n2026-01-06,Bench Press,82,5')
    let streamController
    const file = {
      size: first.byteLength + second.byteLength,
      stream: () => new ReadableStream({
        start(controller) { streamController = controller; controller.enqueue(first) },
      }),
    }
    const pending = importFromApp(file)
    await renderSheet(useUI.getState().sheets.at(-1))
    const bar = () => within(container).getByRole('progressbar', { name: 'File read progress' })
    expect(Number(bar().value)).toBe(first.byteLength)
    await act(async () => { streamController.enqueue(second) })
    expect(Number(bar().value)).toBe(first.byteLength + second.byteLength)
    fireEvent.click(within(container).getByRole('button', { name: 'Cancel import' }))
    await act(async () => { await pending })
    expect(useUI.getState().toastMsg).toBe('Import cancelled')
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
    expect(useStore.getState().S.workouts[0].entries[0].sets[0]).toMatchObject({ weight: 80, r: 5 })
    expect(useUI.getState().sheets).toEqual([])
    expect(useUI.getState().toastMsg).toBe('1 workout imported')
  })

  it('shows one date and says the unit is unknown for a unitless workout file', async () => {
    await preview('Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5')
    expect(within(container).getByText('Mon 5 Jan')).toBeTruthy()
    expect(within(container).getByRole('heading', { name: 'Import history' })).toBeTruthy()
    expect(within(container).getByText('The file does not say which unit its weights are in. Choose the one you logged them in.')).toBeTruthy()
    expect(within(container).queryByRole('status')).toBeNull()
    expect(within(container).queryByText(/sets bring an/)).toBeNull()
    expect(within(container).queryByText(/Not in the library/)).toBeNull()
    expect(within(container).getByText('Workouts')).toBeTruthy()
    expect(within(container).getByText('Sets')).toBeTruthy()
    expect(within(container).getByText('Exercises matched')).toBeTruthy()
    expect(within(container).getByText('Added as your own')).toBeTruthy()
  })

  it('shows the date range and source for a multi-day Hevy file', async () => {
    await preview('Date,Exercise Title,Set Index,Weight,Reps\n2026-01-05,Bench Press,1,80,5\n2026-01-06,Bench Press,1,82,5')
    expect(within(container).getByText('Mon 5 Jan – Tue 6 Jan')).toBeTruthy()
    expect(within(container).getByRole('heading', { name: 'Import from Hevy' })).toBeTruthy()
  })

  it('says weights will be converted when the file unit differs from the profile', async () => {
    await preview('Date,Exercise,Weight,Weight Unit,Reps\n2026-01-05,Bench Press,176,lb,5')
    expect(within(container).getByText('The file is in lb and your profile is in kg, so weights will be converted.')).toBeTruthy()
    expect(within(container).queryByText(/does not say which unit/)).toBeNull()
  })

  it('says the file mixes units when it holds both kg and lb', async () => {
    await preview('Date,Exercise,Weight,Weight Unit,Reps\n2026-01-05,Bench Press,80,kg,5\n2026-01-06,Bench Press,176,lb,5')
    expect(within(container).getByText('The file mixes kg and lb. Each set is converted to kg.')).toBeTruthy()
    expect(within(container).queryByText(/does not say which unit/)).toBeNull()
  })

  it('names Apple Health and says the file mixes units when its weigh-ins hold both kg and lb', async () => {
    const weighIn = (day, unit, value) => `<Record type="HKQuantityTypeIdentifierBodyMass" unit="${unit}" startDate="${day} 07:00:00 +0000" value="${value}"/>`
    await preview(`<HealthData>${weighIn('2026-01-05', 'kg', 80)}${weighIn('2026-01-06', 'lb', 180)}</HealthData>`)
    expect(within(container).getByRole('heading', { name: 'Import from Apple Health' })).toBeTruthy()
    expect(within(container).getByText('The file mixes kg and lb. Each weigh-in is converted to kg.')).toBeTruthy()
  })

  it('shows no unit note when the file unit already matches the profile', async () => {
    await preview('Date,Exercise,Weight Kg,Reps\n2026-01-05,Bench Press,80,5')
    expect(within(container).queryByText(/does not say which unit/)).toBeNull()
    expect(within(container).queryByText(/weights will be converted/)).toBeNull()
    expect(within(container).queryByText(/mixes kg and lb/)).toBeNull()
  })

  it('previews plural duplicate Workouts and offers nothing new when all are duplicates', async () => {
    const text = 'Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5\n2026-01-06,Bench Press,82,5'
    alreadyImported(text)
    await preview(text)
    expect(within(container).getByRole('status').textContent).toBe('2 duplicate workouts will be skipped.')
    expect(within(container).getByRole('button', { name: 'Nothing new to import' }).hasAttribute('disabled')).toBe(true)
  })

  it.each([
    ['one workout row', 'Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5\n2026-01-05,Bench Press,-60,5', '1 row will be left out: no usable date, exercise or numbers, or a row type Sky does not know.'],
    ['several workout rows', 'Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5\n2026-01-05,Bench Press,-60,5\n,Bench Press,80,5', '2 rows will be left out: no usable date, exercise or numbers, or a row type Sky does not know.'],
    ['one weigh-in row', 'Date,Weight\n2026-01-05,80\n2026-01-06,-80', '1 row will be left out: no usable date or weight.'],
    ['several weigh-in rows', 'Date,Weight\n2026-01-05,80\n2026-01-06,\nlater,81', '2 rows will be left out: no usable date or weight.'],
  ])('says %s will be left out', async (_, text, note) => {
    await preview(text)
    expect(within(container).getByText(note)).toBeTruthy()
  })

  it.each([
    ['one value', 'Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,5x5,5', '1 value could not be read and was left blank.'],
    ['several values', 'Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,5x5,5\n2026-01-05,Bench Press,80,8-10', '2 values could not be read and were left blank.'],
  ])('says %s could not be read', async (_, text, note) => {
    await preview(text)
    expect(within(container).getByText(note)).toBeTruthy()
  })

  it.each(['Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5', 'Date,Weight\n2026-01-05,80'])('says nothing about rows left out when every row is used', async text => {
    await preview(text)
    expect(within(container).queryByText(/left out/)).toBeNull()
  })

  it('previews existing weigh-ins that will be left unchanged', async () => {
    const text = 'Date,Weight\n2026-01-05,80\n2026-01-06,81'
    alreadyImported(text)
    await preview(text)
    expect(within(container).getByRole('status').textContent).toBe('2 existing weigh-ins will be left unchanged.')
    expect(within(container).getByRole('button', { name: 'Nothing new to import' }).hasAttribute('disabled')).toBe(true)
  })

  it('previews a single existing weigh-in in the singular', async () => {
    const text = 'Date,Weight\n2026-01-05,80'
    alreadyImported(text)
    await preview(text)
    expect(within(container).getByRole('status').textContent).toBe('1 existing weigh-in will be left unchanged.')
  })

  it.each(/** @type {const} */ ([
    ['none', '1 set has an RIR. Turn on Effort per set in Settings to see it.'],
    ['rir', '1 set brings an RIR with it.']
  ]))('words one imported effort rating in the singular with Effort %s', async (effort, note) => {
    seedProfile(s => { s.effort = effort })
    await preview('Date,Exercise,Weight,Reps,RIR\n2026-01-05,Bench Press,80,5,2')
    expect(within(container).getByText(note)).toBeTruthy()
  })

  it('tells a lifter with Effort off that imported sets bring RIR they will not see', async () => {
    await preview('Date,Exercise,Weight,Reps,RIR\n2026-01-05,Bench Press,80,5,2\n2026-01-05,Squat,100,5,1')
    expect(within(container).getByText('2 sets have an RIR. Turn on Effort per set in Settings to see it.')).toBeTruthy()
  })

  it('tells a lifter with Effort on that imported sets bring RPE', async () => {
    seedProfile(s => { s.effort = 'rir' })
    await preview('Date,Exercise,Weight,Reps,RPE\n2026-01-05,Bench Press,80,5,8\n2026-01-05,Squat,100,5,7')
    expect(within(container).getByText('2 sets bring an RPE with them.')).toBeTruthy()
    expect(within(container).queryByText(/switch on Effort/)).toBeNull()
  })

  it('lists exercises that are not in the library as added as your own', async () => {
    await preview('Date,Exercise,Weight,Reps\n2026-01-05,Zorb Press,40,8\n2026-01-05,Alpha Move,10,8\n2026-01-05,Bench Press,80,5')
    expect(within(container).getByText('Not in the library, so added as your own exercises')).toBeTruthy()
    expect(within(container).getByText('Zorb Press')).toBeTruthy()
    expect(within(container).getByText('Alpha Move')).toBeTruthy()
    expect(within(container).queryByText(/^\+\d+$/)).toBeNull()
  })

  it('lists the twelfth unmatched exercise without a more chip', async () => {
    const names = Array.from({ length: 12 }, (_, i) => `Zorb ${String.fromCharCode(65 + i)} Press`)
    await preview(['Date,Exercise,Weight,Reps', ...names.map(n => `2026-01-05,${n},40,8`)].join('\n'))
    expect(within(container).getByText('Zorb L Press')).toBeTruthy()
    expect(within(container).queryByText(/^\+\d+$/)).toBeNull()
  })

  it('collapses unmatched exercises past the twelfth into a more chip', async () => {
    const names = Array.from({ length: 13 }, (_, i) => `Zorb ${String.fromCharCode(65 + i)} Press`)
    await preview(['Date,Exercise,Weight,Reps', ...names.map(n => `2026-01-05,${n},40,8`)].join('\n'))
    expect(within(container).getByText('+1')).toBeTruthy()
    expect(within(container).queryByText('Zorb M Press')).toBeNull()
  })

  it('previews and imports weigh-ins from a bodyweight file', async () => {
    await preview('Date,Weight\n2026-01-05,80\n2026-01-06,81')
    expect(within(container).getByRole('heading', { name: 'Import history' })).toBeTruthy()
    expect(within(container).getByText('Mon 5 Jan – Tue 6 Jan')).toBeTruthy()
    expect(within(container).getByText(/does not say which unit/)).toBeTruthy()
    expect(within(container).queryByText(/sets bring an/)).toBeNull()
    expect(within(container).queryByText(/Not in the library/)).toBeNull()
    expect(within(container).getByText('Weigh-ins')).toBeTruthy()
    expect(within(container).getByText('New')).toBeTruthy()
    fireEvent.click(within(container).getByRole('button', { name: 'Import' }))
    expect(useStore.getState().S.bodyweight.map(({ date, weight }) => ({ date, weight })))
      .toEqual([{ date: '2026-01-05', weight: 80 }, { date: '2026-01-06', weight: 81 }])
    expect(useUI.getState().sheets).toEqual([])
    expect(useUI.getState().toastMsg).toBe('2 weigh-ins imported')
  })

  it('previews the number of duplicate Workouts that will be skipped', async () => {
    const text = 'Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5'
    const existing = { ...useStore.getState().S, workouts: [], customEx: [] }
    mergeImport(existing, parseImport(text, catalogueOf(existing.customEx), { unit: existing.unit }))
    useStore.getState().replaceState(existing)

    await act(async () => { await importFromApp(fileWithText(text)) })

    const sheet = useUI.getState().sheets.at(-1)
    await renderSheet(sheet)
    expect(within(container).getByRole('status').textContent)
      .toBe('1 duplicate workout will be skipped.')
  })

  it('reports a parse failure and discards records parsed before it', async () => {
    const before = useStore.getState().S
    const file = fileWithText(
      '<HealthData><Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-01-05 08:00:00 +0000" value="80"/>'
    )

    await act(async () => { await importFromApp(file) })

    expect(useStore.getState().S).toBe(before)
    expect(useUI.getState().toastMsg).toBe('Could not read that file')
    expect(useUI.getState().toastStays, 'it waits for the lifter to close it').toBe(true)
    expect(useUI.getState().sheets).toEqual([])
  })

  it('cancels the preview without importing', async () => {
    const before = useStore.getState().S
    await preview('Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5')
    fireEvent.click(within(container).getByRole('button', { name: 'Cancel' }))
    expect(useStore.getState().S).toBe(before)
    expect(useUI.getState().sheets).toEqual([])
    expect(useUI.getState().toastMsg).toBe('')
  })

  it('reports nothing to import when every row is skipped', async () => {
    const before = useStore.getState().S
    let done = false
    await act(async () => { await importFromApp(fileWithText('Date,Exercise,Weight,Reps\n2026-01-05,,80,5'), () => { done = true }) })
    expect(useUI.getState().toastMsg).toBe('Nothing to import from that file')
    expect(useUI.getState().sheets).toEqual([])
    expect(useStore.getState().S).toBe(before)
    expect(done).toBe(false)
  })

  it('reports an empty file and opens no preview', async () => {
    const before = useStore.getState().S
    let done = false
    await act(async () => { await importFromApp(fileWithText(''), () => { done = true }) })
    expect(useUI.getState().toastMsg).toBe('That file is empty')
    expect(useUI.getState().sheets).toEqual([])
    expect(useStore.getState().S).toBe(before)
    expect(done).toBe(false)
  })

  it('reports unrecognised columns and opens no preview', async () => {
    const before = useStore.getState().S
    let done = false
    await act(async () => { await importFromApp(fileWithText('Foo,Bar\n1,2'), () => { done = true }) })
    expect(useUI.getState().toastMsg).toBe("That file's columns aren't recognised. The docs list the supported apps.")
    expect(useUI.getState().sheets).toEqual([])
    expect(useStore.getState().S).toBe(before)
    expect(done).toBe(false)
  })

  it('calls onDone once the preview is open on success', async () => {
    let done = false
    await act(async () => {
      await importFromApp(fileWithText('Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5'), () => { done = true })
    })
    expect(done).toBe(true)
    expect(useUI.getState().sheets).toHaveLength(1)
  })

  it('reports Import cancelled when the read aborts itself', async () => {
    const before = useStore.getState().S
    const file = {
      size: 10,
      stream: () => new ReadableStream({
        pull(controller) { controller.error(new DOMException('The operation was aborted', 'AbortError')) },
      }),
    }
    await act(async () => { await importFromApp(file) })
    expect(useUI.getState().toastMsg).toBe('Import cancelled')
    expect(useUI.getState().sheets).toEqual([])
    expect(useStore.getState().S).toBe(before)
  })
})

describe('a file that names no unit', () => {
  const pick = async name => { await act(async () => { fireEvent.click(within(container).getByRole('radio', { name })) }) }
  const importIt = async () => { await act(async () => { fireEvent.click(within(container).getByRole('button', { name: 'Import' })) }) }

  it('starts on the unit of the Profile and imports in the unit the lifter picks', async () => {
    await preview('Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,100,5')
    expect(within(container).getByRole('radio', { name: 'kg' }).getAttribute('aria-checked')).toBe('true')
    await pick('lb')
    expect(within(container).getByText('The file is in lb and your profile is in kg, so weights will be converted.')).toBeTruthy()
    await importIt()
    expect(useStore.getState().S.workouts[0].entries[0].sets[0].weight).toBe(45.4)
  })

  it('goes back to the numbers as written', async () => {
    await preview('Date,Weight\n2026-01-05,80')
    await pick('lb')
    await pick('kg')
    await importIt()
    expect(useStore.getState().S.bodyweight[0].weight).toBe(80)
  })
})

describe('a file that cannot be imported cleanly', () => {
  it('says when no weigh-in could be read', async () => {
    await choose('Date,Weight\n2026-01-05,x')
    expect(useUI.getState().toastMsg).toBe('No weigh-in in that file could be read')
    expect(useUI.getState().sheets).toEqual([])
  })

  it.each([
    ['one', 1, /^1 workout starts at the same time/], ['several', 2, /^2 workouts start at the same time/],
  ])('warns before adding %s beside a different Workout with the same start', async (_, days, note) => {
    const file = reps => ['Date,Exercise,Weight (kg),Reps', ...Array.from({ length: days }, (__, i) => `2026-01-0${i + 1},Bench Press,80,${reps}`)].join('\n')
    alreadyImported(file(5))
    await preview(file(6))
    expect(within(container).getByText(note)).toBeTruthy()
  })
})

describe('a history file holding one bad row', () => {
  it('leaves it out of the preview, the result and the Training log alike', async () => {
    await preview('Date,Exercise Name,Weight,Reps\n2026-02-01,Bench Press,80,5\n2026-02-02,Bench Press,,')

    expect(within(container).getByText('1 row will be left out: no usable date, exercise or numbers, or a row type Sky does not know.')).toBeTruthy()

    await act(async () => { fireEvent.click(within(container).getByRole('button', { name: 'Import' })) })

    expect(useUI.getState().toastMsg).toBe('1 workout imported')
    expect(useStore.getState().S.workouts.map(w => [w.date, w.entries.map(e => e.sets.length)])).toEqual([['2026-02-01', [1]]])
  })

  it('leaves out a weigh-in too large to store', async () => {
    await preview('Date,Weight\n2026-02-01,80\n2026-02-02,1e308')

    expect(within(container).getByText('1 row will be left out: no usable date or weight.')).toBeTruthy()
    await act(async () => { fireEvent.click(within(container).getByRole('button', { name: 'Import' })) })

    expect(useUI.getState().toastMsg).toBe('1 weigh-in imported')
    expect(useStore.getState().S.bodyweight.map(b => b.date)).toEqual(['2026-02-01'])
  })
})

describe('a history file whose dates can be read two ways', () => {
  const ambiguous = 'Date,Exercise,Weight,Reps\n06/05/2026,Bench Press,80,5'
  const press = async name => {
    await act(async () => { fireEvent.click(within(container).getByRole('button', { name })) })
  }

  it.each([
    ['Wed 6 May (day first)', '2026-05-06'],
    ['Fri 5 Jun (month first)', '2026-06-05'],
  ])('asks before anything is imported, and "%s" gives %s', async (answer, date) => {
    const before = useStore.getState().S
    let done = false
    await preview(ambiguous, () => { done = true })
    expect(within(container).getByText('This file writes dates like 06/05/2026, which can be read two ways.')).toBeTruthy()
    expect(within(container).queryByRole('button', { name: 'Import' })).toBeNull()
    expect(within(container).queryByText(/mixes both orders/)).toBeNull()
    expect(done).toBe(false)

    await press(answer)
    expect(useUI.getState().sheets).toHaveLength(1)
    expect(done).toBe(true)
    expect(useStore.getState().S).toBe(before)

    await renderSheet(useUI.getState().sheets.at(-1))
    await press('Import')
    expect(useStore.getState().S.workouts.map(workout => workout.date)).toEqual([date])
  })

  it('says at once that there is nothing to import when no row could be imported', async () => {
    await choose('Date,Exercise,Weight,Reps\n06/05/2026,,80,5')
    expect(useUI.getState().toastMsg).toBe('Nothing to import from that file')
    expect(useUI.getState().sheets).toEqual([])
  })

  it('imports nothing when cancelled', async () => {
    const before = useStore.getState().S
    await preview(ambiguous)
    await press('Cancel')
    expect(useUI.getState().sheets).toEqual([])
    expect(useStore.getState().S).toBe(before)
  })

  it('warns that rows will be left out when the dates contradict each other', async () => {
    await preview('Date,Exercise,Weight,Reps\n06/15/2026,Bench Press,80,5\n15/07/2026,Bench Press,80,5')
    expect(within(container).getByText('The file mixes both orders. Rows that do not fit your answer will be left out.')).toBeTruthy()
    expect(within(container).getByRole('heading', { name: 'Day first or month first?' })).toBeTruthy()
    expect(useUI.getState().sheets.at(-1).label).toBe('Day first or month first?')
    await press('Month first')
    await renderSheet(useUI.getState().sheets.at(-1))
    expect(within(container).getByText(/^1 row will be left out/)).toBeTruthy()
  })
})
