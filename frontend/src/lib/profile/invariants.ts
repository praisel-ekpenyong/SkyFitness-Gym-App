import { EFFORT } from '../effort-scales.ts'
import { SCHEMA_VERSION } from './upgrades.ts'
import { sortWorkouts } from './workouts.ts'
import type { Profile, SetRow } from '../types.ts'

const EFFECT_TYPES = ['rest:start', 'rest:stop', 'hold:start', 'hold:stop', 'sound:set', 'sound:finish', 'notice', 'open-finish'] as const
export type EffectType = typeof EFFECT_TYPES[number]

export interface CommandTrace { finished: string[], effects: Array<{ type: string }> }

const listOf = <T>(rows: T[] | null | undefined): T[] => Array.isArray(rows) ? rows : []
const workoutsOf = (profile: Profile) => listOf(profile.workouts)
const allWorkoutsOf = (profile: Profile) => [...workoutsOf(profile), ...(profile.active ? [profile.active] : [])]
const entriesOf = (profile: Profile) => allWorkoutsOf(profile).flatMap(workout => listOf(workout.entries))

function repeated(ids: Array<string | undefined>): string | undefined {
  const seen = new Set<string>()
  for (const id of ids) {
    if (id == null) continue
    if (seen.has(id)) return id
    seen.add(id)
  }
  return undefined
}

const firstRepeated = (lists: Array<Array<string | undefined>>) => lists.map(repeated).find(id => id !== undefined)

function firstBadSet(profile: Profile, isBad: (set: SetRow) => boolean): string | undefined {
  const bad = entriesOf(profile).flatMap(entry => listOf(entry.sets)).find(isBad)
  return bad && JSON.stringify(bad)
}

const negative = (value: number | null | undefined) => value != null && value < 0
const outside = (value: number | null | undefined, max: number) => value != null && (value < 0 || value > max)

const PROFILE_RULES: Record<string, (profile: Profile) => string | undefined> = {
  'schema-version': profile => profile.schemaVersion === SCHEMA_VERSION ? undefined : `${profile.schemaVersion}, expected ${SCHEMA_VERSION}`,
  'workouts-sorted': profile => {
    const sorted = sortWorkouts(profile.workouts)
    const at = workoutsOf(profile).findIndex((workout, i) => workout !== sorted[i])
    return at === -1 ? undefined : `position ${at}`
  },
  'workout-ids-unique': profile => repeated(workoutsOf(profile).map(workout => workout.id)),
  'entry-row-ids-unique': profile => firstRepeated(allWorkoutsOf(profile).map(workout => listOf(workout.entries).map(entry => entry.target?.rowId))),
  'set-ids-unique': profile => firstRepeated(entriesOf(profile).map(entry => listOf(entry.sets).map(set => set.id))),
  'set-values-not-negative': profile => firstBadSet(profile, set => negative(set.weight) || negative(set.r)),
  'effort-in-range': profile => firstBadSet(profile, set => outside(set.rir, EFFORT.rir.max) || outside(set.rpe, EFFORT.rpe.max)),
}

const COMMAND_RULES: Record<string, (profile: Profile, trace: CommandTrace) => string | undefined> = {
  'finished-workouts-untouched': (profile, { finished }) => {
    const now = new Set(finishedRecords(profile))
    return finished.find(record => !now.has(record))
  },
  'effect-types-closed': (_, { effects }) => {
    const unknown = effects.find(({ type }) => !EFFECT_TYPES.some(known => known === type))
    return unknown && String(unknown.type)
  },
}

function refuse(rule: string, detail: string | undefined): void {
  if (detail !== undefined) throw new Error(`Profile invariant broken: ${rule} (${detail})`)
}

export const finishedRecords = (profile: Profile): string[] => workoutsOf(profile).map(workout => JSON.stringify(workout))

export function assertProfileInvariants(profile: Profile, trace?: CommandTrace): void {
  for (const [rule, find] of Object.entries(PROFILE_RULES)) refuse(rule, find(profile))
  if (!trace) return
  for (const [rule, find] of Object.entries(COMMAND_RULES)) refuse(rule, find(profile, trace))
}
