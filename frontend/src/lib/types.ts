
export type Unit = 'kg' | 'lb'

export type EffortScale = 'none' | 'rir' | 'rpe'

export type LoggingMode = 'reps' | 'time' | 'cardio'

export type TrainingStyle = 'low' | 'standard' | 'high'

export type ProgressionPolicy = 'off' | 'linear' | 'greyskull' | 'double' | 'time'

export type PrescriptionKind = 'off' | 'first' | 'up' | 'hold' | 'down' | 'deload'

export type SetPhase = 'warmup' | 'work'

export interface PrescriptionRecord {
  kind: PrescriptionKind
  weight?: number
  reps?: number
  sec?: number
  sets?: number
}

export type Reason = [text: string, ...figures: Array<string | number>]

export interface Prescription {
  kind: PrescriptionKind
  policy: ProgressionPolicy
  weight?: number
  reps?: number
  sec?: number
  sets?: number
  why?: Reason
  by?: number
}

export interface ProspectiveReadingLike {
  prescription: Prescription
  unit: Unit
  cfg: Target
  date?: string | null
  routineId?: string | null
}

export interface WeighIn {
  date: string
  weight: number
  t?: number
  unit?: Unit
}

export interface Reminder {
  on: boolean
  time: string
  tz: string | null
}

export interface CustomExercise {
  id: string
  name: string
  bodyPart: string
  tg?: string
  sm?: string[] | string
  mg?: string
  desc?: string
  eq?: string
  custom?: boolean
  st?: string[]
  img?: string
  gif?: string
  missing?: boolean
  muscleGroups?: string[] | string
  muscles?: string[] | string
  targetMuscles?: string[] | string
}

export type Target = {
  id?: string
  rowId?: string
  sets: number
  mode?: LoggingMode
  reps?: number
  repsMin?: number
  repsMax?: number
  weight?: number
  switchedFrom?: number
  sec?: number
  min?: number
  speed?: number
  prog?: ProgressionPolicy
  inc?: number
  bodyweight?: boolean
  side?: boolean
  rest?: number
  group?: string
  notes?: string
  name?: string
}

export interface Routine {
  id: string
  name: string
  icon: string
  prog?: ProgressionPolicy
  ex: Target[]
}

export interface SetRow {
  id?: string
  done: boolean
  phase?: SetPhase
  weight?: number
  r?: number
  sec?: number
  min?: number
  speed?: number
  unit?: Unit
  rir?: number
  rpe?: number
  mode?: LoggingMode
}

export type SetField = { [K in keyof SetRow]-?: NonNullable<SetRow[K]> extends number ? K : never }[keyof SetRow]

export interface MuscleSnapshot {
  name?: string
  bodyPart?: string
  tg?: string
  sm?: string[]
  mg?: string
  muscleWeights?: Record<string, number>
}

export type Entry = {
  id: string
  sets: SetRow[]
  target: Target | Partial<Target> | null
  plan?: PrescriptionRecord | Prescription | null
  prescribed?: PrescriptionRecord | null
  group?: string
  hw?: number
  notes?: string
  unit?: Unit
  topW?: number
  name?: string
  muscleSnapshot?: MuscleSnapshot
  exercise?: CustomExercise
}

export type Workout = {
  id: string
  date: string
  start: number
  end: number | null
  routineId: string | null
  name: string
  bw: number | null
  unit?: Unit
  t?: number
  bwUnit?: Unit
  removedRoutineRowIds?: string[]
  entries: Entry[]
}

export type ActiveWorkout = {
  id: string
  date: string
  start: number
  routineId: string | null
  routineProg?: ProgressionPolicy | null
  name: string
  bw: number | null
  unit?: Unit
  cur: number
  layout?: number
  entries: Entry[]
}

export type Profile = {
  schemaVersion: number
  unit: Unit
  restSec: number
  sound: boolean
  keepAwake: boolean
  askWeighIn: boolean
  theme: 'dark' | 'light'
  accent: string
  body: 'male' | 'female'
  targetW: number | null
  bodyweight: WeighIn[]
  routines: Routine[]
  week: Record<string, string>
  dayPlan: Record<string, string>
  workouts: Workout[]
  active: ActiveWorkout | null
  customEx: CustomExercise[]
  gifSize: string
  favorites: string[]
  reminder: Reminder
  effort: EffortScale | null
  lastExport: number | string | null
  displayName: string | null
  sex: 'male' | 'female' | null
  birthYear: number | null
  trainingStyle: TrainingStyle
  volumeRanges: Record<string, [number, number]>
  _ts?: number
}
