// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import Modals from '../components/Modals.tsx'
import { useStore } from '../store/useStore.ts'
import { seedProfile } from '../test/seed-profile.js'
import { DEF } from '../lib/profile/index.ts'
import { useUI } from '../store/useUI.ts'
import { catalogueOf } from '../lib/catalogue.ts'
import { changeWeighInSheet, weighInSheet, goalSheet } from './bodyweight.tsx'
import { weighInCalendarSheet } from './weigh-in-calendar.tsx'
import { dayOverrideSheet, dayAssignSheet, weekSheet } from './schedule.tsx'
import { glyphPicker } from './routine.tsx'
import { whatTrainedSheet } from './day-lines.tsx'
import { pastWorkoutSheet } from './past-workout.tsx'
import { planToolsSheet } from './plan-tools.tsx'
import { workoutCompleteSheet } from './session.tsx'
import { calendarSheet, recapSheet, workoutDetailSheet } from './history.tsx'
import { correctWorkoutSheet } from './correct-workout.tsx'
import { sexSheet, birthYearSheet } from './profile.tsx'
import { confirmSheet } from './confirm.tsx'
import { exerciseDetailSheet, howToSheet } from './exercise-detail.tsx'
import { addToRoutineSheet } from './add-to-routine.tsx'
import { customExSheet } from './custom-exercise.tsx'
import { exercisePicker } from './exercise-picker.tsx'
import { exConfigSheet } from './exercise-config.tsx'
import { volumeRangesSheet, RangeEditSheet } from './volume.tsx'
import { planImportSheet } from './plan-tools.tsx'
import { exerciseNoteSheet, finishWorkout } from './session.tsx'
import { ImportSummary } from './import.tsx'
import { OverviewSheet, SetsSheet } from './workout-sheets.tsx'
import { ReorderExercisesSheet, ExerciseMenuSheet } from './edit-workout.tsx'
import { installFirst, offerInstall } from './install.tsx'
import { remindAfterWorkout } from './after-workout.tsx'
import { ANDROID, SAFARI, browseWith } from '../test/phone-browser.js'
import { readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sourceFiles } from '../test/source-files.js'

const ex = () => catalogueOf([]).get('0025')
const workout = { id: 'w1', date: '2026-02-15', name: 'Push', start: 1000, end: 1000 + 40 * 60000, routineId: null, bw: null, entries: [] }

const activeWorkout = () => seedProfile(s => {
  s.active = { id: 'a1', date: '2026-02-15', start: 1000, name: 'Push', routineId: null, bw: null, cur: 0, entries: [{ id: '0025', target: { reps: 8, weight: 50 }, sets: [{ weight: 50, r: 8, done: true }] }] }
})
const sheetOf = Component => () => useUI.getState().openSheet(close => <Component close={close} />)

const OPENERS = {
  installFirst: { renders: 'InstallFirst', open: () => { browseWith(SAFARI); installFirst(() => {}) } },
  offerInstall: { renders: 'InstallAndroid', open: () => { browseWith(ANDROID); offerInstall() } },
  remindAfterWorkout: { renders: 'BackupAsk', open: () => { seedProfile(s => { s.workouts = [workout, { ...workout, id: 'w2' }, { ...workout, id: 'w3' }] }); remindAfterWorkout() } },
  weighInSheet: { renders: 'WeighInSheet', open: () => weighInSheet() },
  requiredWeighInSheet: { renders: 'WeighInSheet', open: () => weighInSheet({ required: true }) },
  changeWeighInSheet: { renders: 'ChangeWeighInSheet', open: () => changeWeighInSheet('2026-02-15') },
  weighInCalendarSheet: { renders: 'WeighInCalendar', open: () => weighInCalendarSheet('2026-02-15', () => {}) },
  goalSheet: { renders: 'GoalSheet', open: goalSheet },
  dayOverrideSheet: { renders: 'DaySheet', open: () => dayOverrideSheet('2026-02-16') },
  whatTrainedSheet: { renders: 'WhatTrained', open: () => whatTrainedSheet('2026-02-15') },
  pastWorkoutSheet: { renders: 'PastWorkout', open: () => pastWorkoutSheet('2026-02-15', null) },
  dayAssignSheet: { renders: 'DayAssign', open: () => dayAssignSheet(1) },
  weekSheet: { renders: 'WeekSheet', open: weekSheet },
  glyphPicker: { open: () => glyphPicker(null, () => {}) },
  planToolsSheet: { renders: 'PlanTools', open: planToolsSheet },
  planImportSheet: { renders: 'PlanImport', open: () => planImportSheet({ name: 'PPL', routineCount: 3, exerciseCount: 12, scheduledDays: 0, dropped: 0, unit: null, routines: [], week: {}, customEx: [] }) },
  workoutCompleteSheet: { renders: 'WorkoutComplete', open: workoutCompleteSheet },
  finishSummary: { renders: 'FinishSummary', open: () => { activeWorkout(); finishWorkout() } },
  exerciseNoteSheet: { renders: 'ExerciseNoteSheet', open: () => { activeWorkout(); exerciseNoteSheet(0) } },
  calendarSheet: { renders: 'Calendar', open: () => calendarSheet('2026-02-01') },
  recapSheet: { renders: 'RecapSheet', open: () => recapSheet('2026-02-01') },
  workoutDetailSheet: { renders: 'WorkoutDetail', open: () => workoutDetailSheet(workout) },
  correctWorkoutSheet: { renders: 'CorrectWorkout', open: () => correctWorkoutSheet(workout) },
  sexSheet: { renders: 'SexSheet', open: sexSheet },
  birthYearSheet: { renders: 'BirthYearSheet', open: birthYearSheet },
  titledConfirm: { renders: 'ConfirmDialog', open: () => confirmSheet({ title: 'Delete workout?', message: 'Gone for good.' }) },
  untitledConfirm: { renders: 'ConfirmDialog', open: () => confirmSheet({ message: 'Gone for good.' }) },
  exerciseDetailSheet: { renders: 'ExerciseDetail', open: () => exerciseDetailSheet(ex()) },
  howToSheet: { renders: 'HowTo', open: () => howToSheet(ex()) },
  addToRoutineSheet: { renders: 'AddToRoutine', open: () => addToRoutineSheet(ex()) },
  customExSheet: { renders: 'CustomExForm', open: () => customExSheet(null, () => {}) },
  exercisePicker: { renders: 'ExercisePicker', open: () => exercisePicker(() => {}) },
  exConfigSheet: { renders: 'ExConfig', open: () => exConfigSheet(ex(), { onSave: () => {} }) },
  volumeRangesSheet: { renders: 'VolumeRangesSheet', open: volumeRangesSheet },
  rangeEditSheet: { renders: 'RangeEditSheet', open: () => useUI.getState().openSheet(close => <RangeEditSheet slug="chest" close={close} />) },
  importSummary: {
    renders: 'ImportSummary',
    open: () => useUI.getState().openSheet(close => <ImportSummary close={close}
      parsed={{ kind: 'bodyweight', source: 'Test', from: '2026-02-01', to: '2026-02-02', bodyweight: [{ date: '2026-02-01', weight: 80 }], skipped: 0, fileUnit: '', mixedUnits: false, converted: false }} />),
  },
  setsSheet: {
    renders: 'SetsSheet',
    open: () => { activeWorkout(); useUI.getState().openSheet(close => <SetsSheet close={close} entryIdx={0} send={() => {}} onPick={() => {}} />) },
  },
  overviewSheet: {
    renders: 'OverviewSheet',
    open: () => { activeWorkout(); useUI.getState().openSheet(close => <OverviewSheet close={close} send={() => {}} onAdd={() => {}} onReorder={() => {}} onFinish={() => {}} onDiscard={() => {}} />) },
  },
  reorderExercisesSheet: { renders: 'ReorderExercisesSheet', open: () => { activeWorkout(); sheetOf(ReorderExercisesSheet)() } },
  editWorkoutSheet: {
    renders: 'ExerciseMenuSheet',
    open: () => { activeWorkout(); useUI.getState().openSheet(close => <ExerciseMenuSheet close={close} name="Bench" restTime="1:30" resting={false} hasNote={false} onNote={() => {}} onRest={() => {}} onReplace={() => {}} onRemove={() => {}} />) },
  },
}

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..')

function callText(text, open) {
  let depth = 0
  for (let i = open; i < text.length; i++) {
    const c = text[i]
    if (c === "'" || c === '"' || c === '`') {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++
      continue
    }
    if (c === '(') depth++
    else if (c === ')' && --depth === 0) return text.slice(open, i + 1)
  }
  throw new Error('Unbalanced openSheet call')
}

function openSheetCalls() {
  return sourceFiles(SRC).flatMap(file => {
    const text = readFileSync(file, 'utf8')
    return [...text.matchAll(/\bopenSheet\(/g)]
      .map(m => ({ at: `${relative(SRC, file)}:${text.slice(0, m.index).split('\n').length}`, call: callText(text, m.index + m[0].length - 1) }))
      .filter(({ call }) => !call.startsWith('(render,'))
  })
}

function unnamed({ call }) {
  if (/\blabel\s*:/.test(call)) return null
  const tag = call.match(/<([A-Za-z]\w*)?[\s/>]/)
  if (!tag) return 'renders no JSX the scan can read'
  const component = tag[1] && /^[A-Z]/.test(tag[1]) ? tag[1] : null
  if (!component) return /<h[23][\s>]/.test(call) ? null : 'renders inline JSX with no h2/h3 and passes no label'
  const swept = new Set(Object.values(OPENERS).map(o => o.renders).filter(Boolean))
  return swept.has(component) ? null : `renders <${component}>, which the opener sweep does not open`
}
function accessibleName(dialog) {
  const by = dialog.getAttribute('aria-labelledby')
  if (by) return document.getElementById(by)?.textContent.trim() || ''
  return (dialog.getAttribute('aria-label') || '').trim()
}

let container
let root

beforeAll(async () => {
  await import('../lib/body-paths.js')
})

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
  vi.spyOn(history, 'go').mockImplementation(() => {})
  container = document.createElement('div')
  container.id = 'root'
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => { useUI.setState({ sheets: [] }) })
  if (root) await act(async () => { root.unmount() })
  container?.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('every openSheet call is named', () => {
  it('passes a label, renders an inline h2/h3, or renders a component the sweep opens', () => {
    const calls = openSheetCalls()
    expect(calls.length).toBeGreaterThan(30)
    const misses = calls.map(c => [c.at, unnamed(c)]).filter(([, why]) => why).map(([at, why]) => `${at} ${why}`)
    expect(misses).toEqual([])
  })
})

describe('every sheet opens a named dialog', () => {
  it.each(Object.entries(OPENERS))('%s', async (_, { open }) => {
    await act(async () => { root.render(<Modals />) })
    await act(async () => { open() })
    const dialogs = [...container.querySelectorAll('[role="dialog"], [role="alertdialog"]')]
    expect(dialogs.length).toBeGreaterThan(0)
    for (const dialog of dialogs) expect(accessibleName(dialog)).not.toBe('')
  })
})
