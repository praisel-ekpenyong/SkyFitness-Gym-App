import { catalogueOfProfile } from './catalogue.ts'
import { cleanNote, cleanTarget, ownRest, pickTargetFields } from './target-config.ts'
import { plannedMode } from './set-row.ts'
import { uid, exCount, exLine } from './format.ts'
import { todayISO, DAYN } from './dates.ts'
import { t } from './i18n.ts'
import { sanitizeUnit, targetIn, profileUnit } from './units.ts'
import { actRoutine } from './routines.ts'
import { customExRecord } from './custom-ex-record.ts'
import { supersetGroups } from './supersetFlow.ts'
import { toStoredExercises, toStoredRoutines } from './profile/keys.ts'
import { admitRows } from './profile/normalize.ts'
import { droppedRows, rowCounts, totalOf } from './profile/row-counts.ts'
import { isRecord } from './profile/plain.ts'
import type { Profile, Routine, Target, CustomExercise, Unit } from './types.ts'
import type { Catalogue } from './catalogue.ts'

interface PlanBundle {
  sky_plan: number
  exported: string
  name: string
  unit: Unit
  week: Record<string, string>
  routines: Array<Pick<Routine, 'id' | 'name' | 'icon' | 'prog' | 'ex'>>
  customEx: CustomExercise[]
  [key: string]: unknown
}

const PLAN_FMT = 1
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]

function cleanEx(e: Target, catalogue: Catalogue): Target {
  const mode = plannedMode(e, catalogue)
  const o = pickTargetFields(e, mode)
  o.id = e.id
  o.sets = e.sets
  if (mode === 'time') o.mode = mode
  else delete o.mode
  if (!o.weight) delete o.weight
  if (o.bodyweight === catalogue.isBodyweight(e.id)) delete o.bodyweight
  if (o.side) o.side = true
  else delete o.side
  if (!o.prog) delete o.prog
  if (!(Number(o.inc) > 0)) delete o.inc
  const rest = ownRest(o)
  if (rest != null) o.rest = rest
  else delete o.rest
  if (!o.group) delete o.group
  const notes = cleanNote(o.notes)
  if (notes) o.notes = notes
  else delete o.notes
  return o
}

export function buildPlanBundle(S: Profile, name?: string): PlanBundle {
  const catalogue = catalogueOfProfile(S)
  const routines = (S.routines || []).map(r => ({
    id: r.id, name: r.name, icon: r.icon, ...(r.prog ? { prog: r.prog } : {}), ex: (r.ex || []).map(e => cleanEx(e, catalogue))
  }))
  const usedIds = new Set(routines.flatMap(r => r.ex.map(e => e.id)))
  const customEx = (S.customEx || [])
    .filter(c => usedIds.has(c.id))
    .map(c => customExRecord(c, { dropEmpty: true }))
  const week: Record<string, string> = {}
  WEEK_ORDER.forEach(d => { if (S.week?.[d]) week[d] = S.week[d] })
  return {
    sky_plan: PLAN_FMT, exported: todayISO(), name: name || '', unit: sanitizeUnit(S.unit), week,
    routines: toStoredRoutines(routines), customEx: toStoredExercises(customEx),
  }
}

export function parsePlan(raw: unknown, catalogue: Catalogue): { name: string, unit: Unit | null, routines: Routine[], week: Record<string, string>, customEx: CustomExercise[], dropped: number, routineCount: number, exerciseCount: number, scheduledDays: number } {
  const data = typeof raw === 'string' ? JSON.parse(raw) : raw
  if (!isRecord(data) || !data.sky_plan || !Array.isArray(data.routines)) {
    throw new Error(t('this isn’t a Sky plan file'))
  }
  if (!(Number(data.sky_plan) <= PLAN_FMT)) throw new Error(t('this plan is from a newer version of Sky. Update Sky, then import it again'))
  const file = { routines: data.routines, customEx: data.customEx, week: data.week }
  const admitted = admitRows(file)
  const { customEx, week } = admitted
  let dropped = totalOf(droppedRows(rowCounts(file), rowCounts(admitted)))
  const known = new Set(customEx.map(c => c.id))
  const routines = admitted.routines.map(r => ({
    ...r,
    ex: r.ex.filter(e => {
      const ok = known.has(e.id ?? '') || catalogue.has(e.id)
      if (!ok) dropped++
      return ok
    })
  }))
  return {
    name: typeof data.name === 'string' || typeof data.name === 'number' ? String(data.name).trim() : '',
    unit: typeof data.unit === 'string' ? sanitizeUnit(data.unit) : null,
    routines,
    week,
    customEx,
    dropped,
    routineCount: routines.length,
    exerciseCount: routines.reduce((n, r) => n + r.ex.length, 0),
    scheduledDays: Object.keys(week).length
  }
}

export function mergePlan(s: Profile, bundle: { unit: Unit | null, routines: Routine[], week: Record<string, string>, customEx: CustomExercise[] }, { schedule }: { schedule?: boolean } = {}): { routines: number } {
  const catalogue = catalogueOfProfile(s)
  s.customEx = s.customEx || []
  const unit = sanitizeUnit(s.unit)
  const fileUnit = bundle.unit || unit
  const exIdMap: Record<string, string> = {}
  bundle.customEx.forEach(c => {
    const same = s.customEx.find(x => (x.name || '').toLowerCase() === (c.name || '').toLowerCase() && x.bodyPart === c.bodyPart)
    if (same) { exIdMap[c.id] = same.id; return }
    const nid = uid()
    exIdMap[c.id] = nid
    s.customEx = [...s.customEx, customExRecord({ ...c, id: nid }, { dropEmpty: true })]
  })
  const ridMap: Record<string, string> = {}
  bundle.routines.forEach((r: Routine & { emoji?: string }) => {
    const ex = (r.ex || []).map(e => {
      const target = targetIn(e, fileUnit, unit)
      const id = (e.id && exIdMap[e.id]) || e.id || ''
      const withId = { ...target, id }
      return { ...cleanTarget(withId, plannedMode(withId, catalogue), catalogue, r), id, ...(target.group ? { group: target.group } : {}) }
    })
    const { result } = actRoutine(s, { type: 'import', routine: { name: r.name || t('Shared routine'), icon: r.icon ?? r.emoji, prog: r.prog, ex } })
    if (result?.id) ridMap[r.id] = result.id
  })
  if (schedule) {
    WEEK_ORDER.forEach(d => { delete s.week[d] })
    Object.entries(bundle.week || {}).forEach(([d, oldId]) => {
      if (ridMap[oldId]) s.week[d] = ridMap[oldId]
    })
  }
  return { routines: bundle.routines.length }
}

interface PrintedExercise { name: string, part: string, line: string }
export interface PrintedRoutine { name: string, count: string, groups: PrintedExercise[][] }
interface PrintedDay { day: string, routine: string | null }
export interface PlanPrintData { owner: string, date: string, week: PrintedDay[], routines: PrintedRoutine[] }

export function planPrintData(S: Profile, owner?: string): PlanPrintData {
  const unit = profileUnit(S)
  const catalogue = catalogueOfProfile(S)
  const week = WEEK_ORDER.map(d => {
    const r = S.routines.find(x => x.id === S.week?.[d])
    return { day: t(DAYN[d]), routine: r ? r.name : null }
  })
  const routines = (S.routines || []).filter(r => r.ex && r.ex.length).map(r => ({
    name: r.name,
    count: exCount(r.ex.length),
    groups: supersetGroups(r.ex).map(group => group.map(i => {
      const e = r.ex[i]
      const ex = catalogue.get(e.id)
      return {
        name: ex ? ex.name : t('Unknown exercise'),
        part: ex && ex.bodyPart && ex.bodyPart !== 'cardio' ? ex.bodyPart : '',
        line: exLine(e, unit, catalogue)
      }
    }))
  }))
  return { owner: owner || '', date: todayISO(), week, routines }
}
