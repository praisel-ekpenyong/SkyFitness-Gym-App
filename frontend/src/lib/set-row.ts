import { WEIGHT_NUDGE } from './units.ts'
import { EFFORT } from './effort-scales.ts'
import { t } from './i18n.ts'

import type { LoggingMode, SetPhase, SetRow, SetField, Target, Entry, CustomExercise } from './types.ts'
import type { Catalogue } from './catalogue.ts'

const MODES: readonly LoggingMode[] = Object.freeze(['reps', 'time', 'cardio'])

export const ROW_DEFAULTS = Object.freeze({
  cardio: Object.freeze({ min: 20, speed: 8 }),
  time: Object.freeze({ sec: 45, weight: 0 }),
  reps: Object.freeze({ reps: 10, weight: 0 }),
})

export const SETS_DEFAULTS = Object.freeze({ cardio: 1, time: 3, reps: 3 })

function ensurePlainObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function asMode(value: unknown): LoggingMode | null {
  const token = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return token === 'reps' || token === 'time' || token === 'cardio' ? token : null
}

function normalizeMode(value: unknown): LoggingMode {
  return asMode(value) ?? 'reps'
}

function modeFromUnit(value: unknown): LoggingMode | null {
  const token = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (['rep', 'reps', 'repetition', 'repetitions'].includes(token)) return 'reps'
  if (['sec', 'secs', 'second', 'seconds'].includes(token)) return 'time'
  if (['min', 'mins', 'minute', 'minutes'].includes(token)) return 'cardio'
  return null
}

function explicitMode(obj: Record<string, unknown>): LoggingMode | null {
  return asMode(obj.mode) || modeFromUnit(obj.unit)
}

function inferredMode(value: unknown): LoggingMode | null {
  const obj = ensurePlainObject(value)
  const explicit = explicitMode(obj)
  if (explicit) return explicit
  if (String(obj.mode || '').trim().toLowerCase() === 'amrap') return 'reps'
  if (obj.min != null || obj.speed != null) return 'cardio'
  if (obj.sec != null || obj.seconds != null || obj.durationSec != null) return 'time'
  if (obj.r != null || obj.reps != null || obj.actualReps != null) return 'reps'
  return null
}

function isEntryLike(value: unknown): value is Partial<Entry> {
  return !!value && typeof value === 'object' && !Array.isArray(value) && ('target' in value || ('sets' in value && Array.isArray(value.sets)))
}

function unpackEntry(entry: Entry | Partial<Entry> | Record<string, unknown> | null | undefined): { source: Record<string, unknown>; target: Record<string, unknown>; sets: SetRow[] } {
  const source = ensurePlainObject(entry)
  const target = ensurePlainObject(source.target || source)
  const sets: SetRow[] = Array.isArray(source.sets) ? source.sets : []
  return { source, target, sets }
}

export const isBodyweight = (cfg: Partial<Target> | null | undefined, catalogue: Catalogue): boolean =>
  (cfg && cfg.bodyweight != null ? !!cfg.bodyweight : catalogue.isBodyweight(cfg && cfg.id))
export const isPerSide = (cfg: Partial<Target> | null | undefined): boolean => !!(cfg && cfg.side)
export const sideReps = (reps: number | null | undefined): number => (reps || 0) / 2
export const repStep = (cfg: Partial<Target> | null | undefined): number => (isPerSide(cfg) ? 2 : 1)

export function plannedMode(source: Partial<Target> | Entry | CustomExercise | null | undefined, catalogue: Catalogue): LoggingMode {
  const obj = ensurePlainObject(source)
  const cfg = isEntryLike(source)
    ? { ...ensurePlainObject(obj.target), id: obj.id ?? ensurePlainObject(obj.target).id }
    : obj
  const mode = asMode(cfg.mode)
  if (mode) return mode
  return catalogue.isCardio(typeof cfg.id === 'string' ? cfg.id : undefined) ? 'cardio' : 'reps'
}

function modeForSet(set: Partial<SetRow> | Record<string, unknown> | null | undefined, target: Partial<Target> | Record<string, unknown> | null | undefined = {}): LoggingMode {
  return explicitMode(ensurePlainObject(set)) || inferredMode(target) || inferredMode(set) || 'reps'
}

function strictEntryMode(entry: Entry | Partial<Entry> | Record<string, unknown> | null | undefined): LoggingMode | null {
  const { source, target, sets } = unpackEntry(entry)
  const work = sets.filter(isWorkSet)
  const observed = work.length ? work : sets
  const modes = [...new Set(observed.map(set => modeForSet(set, target)))]
  if (modes.length > 1) return null
  if (modes.length === 1) return modes[0]
  return inferredMode(target) || modeForSet(source, target)
}

export function loggedMode(source: Partial<SetRow> | null | undefined, options?: { target?: Partial<Target> | Record<string, unknown> | null }): LoggingMode
export function loggedMode(source: Entry | Partial<Entry>, options?: { metric?: boolean }): LoggingMode | null
export function loggedMode(source: Partial<SetRow> | Entry | Partial<Entry> | Record<string, unknown> | null | undefined, options: { target?: Partial<Target> | Record<string, unknown> | null; metric?: boolean } = {}): LoggingMode | null {
  if (!isEntryLike(source)) return modeForSet(source, options?.target)
  if (options?.metric) {
    for (const mode of MODES) {
      if (performedRowsForMode(source, mode).length) return mode
    }
  }
  return strictEntryMode(source)
}

function phaseForSet(set: Partial<SetRow> | Record<string, unknown> | null | undefined): SetPhase {
  const source = ensurePlainObject(set)
  const token = typeof source.phase === 'string' ? source.phase.trim().toLowerCase() : ''
  return token === 'warmup' || token === 'warm-up' || token === 'warm_up' ? 'warmup' : 'work'
}

export function isWarmupRow(set: Partial<SetRow> | Record<string, unknown> | null | undefined): boolean {
  return phaseForSet(set) === 'warmup'
}

export const isWorkSet = (set: Partial<SetRow> | null | undefined): boolean => !isWarmupRow(set)

export const isPerformed = (set: Partial<SetRow> | null | undefined): boolean => !!set?.done

export const workSets = (entry: Entry | Partial<Entry> | null | undefined): SetRow[] => (Array.isArray(entry?.sets) ? entry.sets : []).filter(isWorkSet)

export const doneWorkSets = (entry: Entry | Partial<Entry> | null | undefined): SetRow[] => workSets(entry).filter(isPerformed)

export const hasWorkSet = (entry: Entry | Partial<Entry> | null | undefined): boolean => doneWorkSets(entry).length > 0

function performedRowsForMode(entry: Entry | Partial<Entry> | null | undefined, mode: LoggingMode): SetRow[] {
  const { target, sets } = unpackEntry(entry)
  const expectedMode = normalizeMode(mode)
  return sets.filter(set => isWorkSet(set) && isPerformed(set) && modeForSet(set, target) === expectedMode)
}

export function metricRowsForEntry(entry: Entry | Partial<Entry> | null | undefined, mode?: LoggingMode | string): SetRow[] {
  if (!entry) return []
  const resolved = asMode(mode) ?? loggedMode(entry, { metric: true })
  return resolved ? performedRowsForMode(entry, resolved) : []
}

function makeCardioRow(target: Partial<Target>, prev: Partial<SetRow> | null, base: SetRow): SetRow {
  const min = prev?.min ?? target.min ?? ROW_DEFAULTS.cardio.min
  const speed = prev?.speed ?? target.speed ?? ROW_DEFAULTS.cardio.speed
  return { min, speed, ...base }
}

function makeTimeRow(target: Partial<Target>, prev: Partial<SetRow> | null, base: SetRow): SetRow {
  const sec = prev?.sec ?? target.sec ?? ROW_DEFAULTS.time.sec
  const w = prev?.weight ?? target.weight ?? ROW_DEFAULTS.time.weight
  return { sec, weight: w, ...base }
}

function makeRepsRow(target: Partial<Target>, prev: Partial<SetRow> | null, base: SetRow): SetRow {
  const w = prev?.weight ?? target.weight ?? ROW_DEFAULTS.reps.weight
  const r = prev?.r ?? target.reps ?? ROW_DEFAULTS.reps.reps
  return { weight: w, r, ...base }
}

export function makeRow(mode: LoggingMode | string, target: Partial<Target> = {}, { prev = null, warmup = false }: { prev?: Partial<SetRow> | null; warmup?: boolean } = {}): SetRow {
  const m = normalizeMode(mode)
  const base: SetRow = warmup ? { done: false, phase: 'warmup' } : { done: false }
  if (m === 'cardio') return makeCardioRow(target, prev, base)
  if (m === 'time') return makeTimeRow(target, prev, base)
  return makeRepsRow(target, prev, base)
}

export function cascadeWeight(rows: SetRow[], from: number, value: number | null | undefined): SetRow[] {
  const warm = isWarmupRow(rows[from])
  const next = rows.slice()
  for (let j = from + 1; j < next.length; j++) {
    if (isWarmupRow(next[j]) === warm && !isPerformed(next[j])) {
      next[j] = { ...next[j] }
      if (value == null) delete next[j].weight
      else next[j].weight = value
    }
  }
  return next
}

export function insertWarmupRow(rows: SetRow[], mode: LoggingMode | string, target: Partial<Target> = {}): SetRow[] {
  const firstWork = rows.findIndex(isWorkSet)
  const at = firstWork === -1 ? rows.length : firstWork
  const l = rows[at - 1] || rows[rows.length - 1]
  const warm = makeRow(mode, target, { prev: l || null, warmup: true })
  const next = rows.slice()
  next.splice(at, 0, warm)
  return next
}

export function removeRowAt(rows: SetRow[], i: number): SetRow[] {
  if (rows.length <= 1) return rows.slice()
  const next = rows.slice()
  next.splice(i, 1)
  return next
}

interface RowColumn { f: SetField, step: number, dec: boolean, hd: string, unit: string, min?: number, max?: number, eff?: 'rir' | 'rpe', opt?: boolean }

export function columnsFor(entry: Entry, catalogue: Catalogue, { unit, effort }: { unit: string; effort: 'none' | 'rir' | 'rpe' }): { col1: RowColumn; col2: RowColumn | null; col3: RowColumn | null } {
  const mode = plannedMode(entry, catalogue)
  const cfg = { ...(entry.target || {}), id: entry.id }
  const bodyweight = mode !== 'cardio' && isBodyweight(cfg, catalogue)
  const added = bodyweight && entry.sets.some(s => (s.weight ?? 0) > 0)
  const loadCol: RowColumn = { f: 'weight', step: WEIGHT_NUDGE, dec: true, hd: bodyweight ? t('Added ({0})', unit) : t('Weight ({0})', unit), unit }
  const repCol: RowColumn = { f: 'r', step: repStep(cfg), dec: false, hd: t('Reps'), unit: t('reps') }
  const loadless = bodyweight && !added
  if (mode === 'cardio') {
    return {
      col1: { f: 'min', step: 1, dec: false, hd: t('Duration (min)'), unit: t('min') },
      col2: { f: 'speed', step: 0.5, dec: true, hd: t('Speed (km/h)'), unit: t('km/h') },
      col3: null,
    }
  }
  if (mode === 'time') {
    return {
      col1: { f: 'sec', step: 5, dec: false, hd: t('Seconds'), unit: t('sec') },
      col2: loadless ? null : loadCol,
      col3: null,
    }
  }
  const scale = effort === 'none' ? null : EFFORT[effort]
  return {
    col1: loadless ? repCol : loadCol,
    col2: loadless ? null : repCol,
    col3: scale ? { ...scale, eff: scale.f, dec: true, opt: true, hd: t(scale.hd), unit: t(scale.hd) } : null,
  }
}
