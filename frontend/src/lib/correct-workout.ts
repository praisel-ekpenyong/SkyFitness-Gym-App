import { entryUnit, profileUnit } from './units.ts'
import { columnsFor, isPerformed, loggedMode } from './set-row.ts'
import { effortOf } from './effort.ts'
import { isCleanSet } from './profile/repair.ts'
import { readProspectivePrescription } from './prospective-prescription.ts'
import type { Catalogue } from './catalogue.ts'
import type { Entry, Profile, SetField, SetRow, Workout } from './types.ts'

export type SetCorrection = { entry: number, set: number } & ({ field: SetField, value: number | null } | { field: 'done', value: boolean })

const FIELDS: ReadonlySet<string> = new Set(['done', 'weight', 'r', 'sec', 'min', 'speed', 'rir', 'rpe'])

export function applyCorrection(set: SetRow, { field, value }: SetCorrection): SetRow {
  if (value !== null) return { ...set, [field]: value }
  const cleared = { ...set }
  Reflect.deleteProperty(cleared, field)
  return cleared
}

function correctedEntry(entry: Entry, corrections: SetCorrection[]): Entry | null {
  const sets = [...entry.sets]
  for (const correction of corrections) {
    const set = sets[correction.set]
    if (!set) return null
    sets[correction.set] = applyCorrection(set, correction)
  }
  if (!sets.every(set => typeof set.done === 'boolean' && isCleanSet(set))) return null
  if (entry.sets.some(isPerformed) && !sets.some(isPerformed)) return null
  const next = { ...entry, sets }
  if (corrections.some(c => c.field === 'weight' || c.field === 'done')) delete next.topW
  return next
}

function refreshPlans(S: Profile, at: number, corrected: ReadonlySet<number>): void {
  const workout = S.workouts[at]
  const later = new Set(S.workouts.slice(at + 1).flatMap(w => w.entries.map(e => e.id)))
  const { prescriptionRecord } = readProspectivePrescription({ ...workout, cur: 0 }, S)
  workout.entries.forEach((entry, i) => {
    if (!corrected.has(i) || !entry.plan || later.has(entry.id)) return
    const plan = prescriptionRecord(i)
    if (plan) entry.plan = plan
  })
}

export function correctWorkout(S: Profile, id: string, corrections: SetCorrection[]): boolean {
  const at = S.workouts.findIndex(w => w.id === id)
  if (at < 0 || !corrections.length || !corrections.every(c => FIELDS.has(c.field))) return false
  const entries = [...S.workouts[at].entries]
  const touched = new Set(corrections.map(c => c.entry))
  for (const i of touched) {
    const next = entries[i] && correctedEntry(entries[i], corrections.filter(c => c.entry === i))
    if (!next) return false
    entries[i] = next
  }
  S.workouts = S.workouts.map((w, i) => (i === at ? { ...w, entries } : w))
  refreshPlans(S, at, touched)
  return true
}

export function correctionColumns(S: Profile, workout: Workout, entry: Entry, set: SetRow, catalogue: Catalogue) {
  const effort = set.rir != null ? 'rir' : set.rpe != null ? 'rpe' : effortOf(S)
  const target = { ...entry.target, mode: loggedMode(set, { target: entry.target }) }
  const unit = set.unit ?? entryUnit(entry, workout, profileUnit(S))
  return columnsFor({ ...entry, target }, catalogue, { unit, effort })
}
