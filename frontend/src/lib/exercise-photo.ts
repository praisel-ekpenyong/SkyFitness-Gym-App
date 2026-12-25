import { primaryMuscleOf } from './muscles.ts'

import type { CustomExercise } from './types.ts'

type ExercisePhoto = 'back' | 'barbell' | 'calves' | 'curl' | 'deadlift' | 'dumbbell' | 'legs' | 'plank' | 'pulldown'
  | 'pullup' | 'push' | 'pushdown' | 'pushup' | 'shoulders' | 'situp' | 'squat' | 'treadmill'

type Gear = 'bar' | 'machine' | 'free'
type PhotoByGear = { any: ExercisePhoto } & Partial<Record<Gear, ExercisePhoto>>

const GEAR: [Gear, ReadonlySet<string>][] = [
  ['machine', new Set(['cable', 'leverage machine', 'smith machine', 'sled machine', 'assisted'])],
  ['bar', new Set(['barbell', 'ez barbell', 'olympic barbell', 'trap bar'])],
  ['free', new Set(['body weight', 'band', 'resistance band', 'rope', 'stability ball', 'bosu ball', 'roller', 'wheel roller'])],
]

const BY_MOVEMENT: [RegExp, ExercisePhoto][] = [
  [/push[- ]?ups?\b/i, 'pushup'],
  [/(pull|chin)[- ]?ups?\b/i, 'pullup'],
  [/pull[- ]?downs?\b/i, 'pulldown'],
  [/\bdeadlifts?\b/i, 'deadlift'],
  [/\bplanks?\b/i, 'plank'],
  [/\bsquats?\b/i, 'squat'],
]

const CHEST: PhotoByGear = { bar: 'barbell', free: 'pushup', any: 'push' }
const BACK: PhotoByGear = { machine: 'pulldown', free: 'pullup', bar: 'deadlift', any: 'back' }
const LEGS: PhotoByGear = { machine: 'legs', any: 'squat' }
const CALVES: PhotoByGear = { any: 'calves' }
const SHOULDERS: PhotoByGear = { any: 'shoulders' }
const CURL: PhotoByGear = { any: 'curl' }
const CORE: PhotoByGear = { any: 'situp' }

const BY_MUSCLE: Record<string, PhotoByGear> = {
  chest: CHEST,
  lats: BACK, 'upper-back': BACK, 'lower-back': BACK, trapezius: BACK,
  shoulders: SHOULDERS, 'front-delts': SHOULDERS, 'side-delts': SHOULDERS, 'rear-delts': SHOULDERS,
  triceps: { any: 'pushdown' }, biceps: CURL, forearm: CURL,
  abs: CORE, obliques: CORE, serratus: CORE,
  quadriceps: LEGS, hamstring: LEGS, gluteal: LEGS, adductors: LEGS, 'hip-flexors': LEGS,
  calves: CALVES, tibialis: CALVES,
  cardio: { any: 'treadmill' },
}

const gearOf = (eq = 'body weight') => GEAR.find(([, names]) => names.has(eq))?.[0]

const outsideBrackets = (name = '') => name.replace(/\(.*?\)/g, '')

function photoByMuscle(ex: CustomExercise): ExercisePhoto {
  const photos = BY_MUSCLE[primaryMuscleOf(ex) ?? '']
  if (!photos) return 'dumbbell'
  const gear = gearOf(ex.eq)
  return (gear && photos[gear]) ?? photos.any
}

export function exercisePhoto(ex: CustomExercise, mode: string): ExercisePhoto {
  if (mode === 'cardio') return 'treadmill'
  const name = outsideBrackets(ex.name)
  const photo = BY_MOVEMENT.find(([movement]) => movement.test(name))?.[1] ?? photoByMuscle(ex)
  return mode === 'time' && photo === 'situp' ? 'plank' : photo
}
