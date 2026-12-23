import { evaluateSetMilestone, judgeNextPrescription, routineAtStart, workoutProgressionItems } from './progression.ts'
import { prescribedOf, readWorkout } from './progression-stream.ts'
import { defaultConfig } from './target-config.ts'
import { sanitizeUnit } from './units.ts'
import { catalogueOfProfile } from './catalogue.ts'
import type { Entry, Workout, ActiveWorkout, Profile, Unit, Target, Prescription, PrescriptionRecord } from './types.ts'
import type { Position } from './progression-stream.ts'
import type { RoutinePolicy } from './progression.ts'

interface ProspectiveReading {
  id: string
  entry: Entry
  date: string
  routineId: string | null
  prescription: Prescription
  prescriptionRecord: PrescriptionRecord | null
  unit: Unit
  cfg: Target
  judged: ReturnType<typeof readWorkout>
  progress: number
  step: number
}

interface ProspectivePrescription {
  workout: Workout
  items: readonly ProspectiveReading[]
  milestone: (entryIdx: number, setIdx: number) => ReturnType<typeof evaluateSetMilestone>
  progressionItems: () => ReturnType<typeof workoutProgressionItems>
  prescriptionRecord: (entryIdx: number) => PrescriptionRecord | null
}

const UNKNOWN_END = null as unknown as number

function freezePrescriptionRecord(prescription: Prescription | PrescriptionRecord | null | undefined): PrescriptionRecord | null {
  if (!prescription || typeof prescription !== 'object') return null
  const record: PrescriptionRecord = { kind: prescription.kind }
  for (const key of ['weight', 'reps', 'sec', 'sets'] as const) {
    if (prescription[key] != null) record[key] = prescription[key]
  }
  return record
}

type ReadableWorkout = Omit<ActiveWorkout, 'cur'> & { cur?: number }

const EMPTY_ACTIVE: ActiveWorkout = {
  id: 'prospective-prescription', date: '', start: 0, routineId: null, name: '', bw: null,
  unit: 'kg', cur: 0, entries: []
}

function freezeEntryPrescriptionRecord(entry: Entry): Entry {
  const copy = { ...entry }
  const record = freezePrescriptionRecord(entry.plan)
  if (record) copy.plan = record
  else delete copy.plan
  copy.prescribed = record
  return copy
}

function standInWorkout(active: ReadableWorkout, S: Partial<Profile>): Workout {
  return {
    id: active.id,
    date: active.date,
    start: active.start,
    end: UNKNOWN_END,
    routineId: active.routineId,
    name: active.name,
    bw: active.bw,
    unit: sanitizeUnit(active.unit || S.unit),
    entries: active.entries.map(freezeEntryPrescriptionRecord)
  }
}

function judgingContext(S: Partial<Profile>, workout: Workout, logged: boolean, routineProg: ActiveWorkout['routineProg']): { finished: Partial<Profile>, unit: Unit, routine: RoutinePolicy | null } {
  const unit = sanitizeUnit(workout.unit || S.unit)
  const finished = logged ? { ...S, unit } : { ...S, unit, workouts: [...(S.workouts || []), workout] }
  const routineId = workout.routineId ?? S.active?.routineId ?? null
  const routine = routineAtStart({ routineId, ...(routineProg === undefined ? {} : { routineProg }) }, S.routines)
  return { finished, unit, routine }
}

function readingFor(entry: Entry, finished: Partial<Profile>, workout: Workout, routine: RoutinePolicy | null, unit: Unit, at: Position): ProspectiveReading {
  const catalogue = catalogueOfProfile(finished)
  const cfg = { ...defaultConfig(entry.id, catalogue), ...(entry.target || {}), id: entry.id }
  const prescribed = prescribedOf(finished, { workout, entry, target: cfg, at })
  const { prescription, step, progress } = judgeNextPrescription(finished, cfg, routine, at)
  return {
    id: entry.id,
    entry,
    date: workout.date,
    routineId: workout.routineId,
    prescription,
    step,
    progress,
    unit,
    cfg,
    judged: readWorkout(entry, cfg, workout, unit, catalogue, prescribed),
    prescriptionRecord: freezePrescriptionRecord(prescription)
  }
}

export function readProspectivePrescription(active: ReadableWorkout | null | undefined, profile: Profile | null | undefined): ProspectivePrescription {
  const S: Partial<Profile> = profile && typeof profile === 'object' ? profile : {}
  const A: ReadableWorkout = active && typeof active === 'object' ? active : EMPTY_ACTIVE
  const logged = active ? (S.workouts || []).find(w => w.id === A.id) : null
  const workout = logged || standInWorkout(A, S)
  const { finished, unit, routine } = judgingContext(S, workout, !!logged, A.routineProg)

  const items = Object.freeze(workout.entries.map((entry, index) =>
    Object.freeze(readingFor(entry, finished, workout, routine, unit, { entries: workout.entries, index }))))
  if (!logged) {
    Object.freeze(workout.entries)
    for (const entry of workout.entries) Object.freeze(entry)
    Object.freeze(workout)
  }
  const source = A.entries
  return Object.freeze({
    workout,
    items,
    milestone: (entryIdx: number, setIdx: number) => {
      const reading = items[entryIdx]
      return reading ? evaluateSetMilestone(source[entryIdx], setIdx, { reading }) : null
    },
    progressionItems: () => workoutProgressionItems(workout, S, items),
    prescriptionRecord: (entryIdx: number) => items[entryIdx]?.prescriptionRecord || null
  })
}
