
import { catalogueOfProfile } from './catalogue.js'
import { cleanNote, cleanTarget, ownRest, pickTargetFields } from './target-config.js'
import { plannedMode } from './set-row.js'
import { uid, exCount, exLine } from './format.js'
import { todayISO, DAYN } from './dates.js'
import { t } from './i18n.js'
import { sanitizeUnit, targetIn, profileUnit } from './units.js'
import { actRoutine } from './routines.js'
import { customExRecord } from './custom-ex-record.js'
import { supersetGroups } from './supersetFlow.js'
import { toInMemoryExercises, toInMemoryRoutines, toStoredExercises, toStoredRoutines } from './profile/keys.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Routine} Routine */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./types.js').CustomExercise} CustomExercise */
/** @typedef {import('./types.js').Unit} Unit */
/** @typedef {import('./catalogue.js').Catalogue} Catalogue */

const PLAN_FMT = 1
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]

/** @param {Target} e @param {Catalogue} catalogue @returns {Target} */
function cleanEx(e, catalogue) {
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

/**
 * Build a shareable Plan file bundle from `S`.
 * @param {Profile} S
 * @param {string} [name]
 */
export function buildPlanBundle(S, name) {
  const catalogue = catalogueOfProfile(S)
  const routines = (S.routines || []).map(r => ({
    id: r.id, name: r.name, icon: r.icon, ...(r.prog ? { prog: r.prog } : {}), ex: (r.ex || []).map(e => cleanEx(e, catalogue))
  }))
  const usedIds = new Set(routines.flatMap(r => r.ex.map(e => e.id)))
  const customEx = (S.customEx || [])
    .filter(c => usedIds.has(c.id))
    .map(c => customExRecord(c, { dropEmpty: true }))
  /** @type {Record<string, string>} */
  const week = {}
  WEEK_ORDER.forEach(d => { if (S.week?.[d]) week[d] = S.week[d] })
  return {
    sky_plan: PLAN_FMT, exported: todayISO(), name: name || '', unit: sanitizeUnit(S.unit), week,
    routines: toStoredRoutines(routines), customEx: toStoredExercises(customEx),
  }
}

/**
 * Parse and validate a shareable Plan file payload.
 * @param {unknown} raw
 * @param {Catalogue} catalogue - The exercises the user already has; a plan exercise found neither here nor in the file is dropped.
 * @returns {{ name: string, unit: Unit | null, routines: Routine[], week: Record<string, string>, customEx: CustomExercise[], dropped: number, routineCount: number, exerciseCount: number, scheduledDays: number }}
 */
export function parsePlan(raw, catalogue) {
  const data = typeof raw === 'string' ? JSON.parse(raw) : raw
  if (!data || typeof data !== 'object' || !data.sky_plan || !Array.isArray(data.routines)) {
    throw new Error(t('this isn’t a Sky plan file'))
  }
  /** @type {CustomExercise[]} */
  const customEx = toInMemoryExercises((Array.isArray(data.customEx) ? data.customEx : []).filter((/** @type {CustomExercise} */ c) => c && c.id))
  const known = new Set(customEx.map(c => c.id))
  let dropped = 0
  /** @type {Routine[]} */
  const routines = toInMemoryRoutines(data.routines).filter((/** @type {Routine} */ r) => r && Array.isArray(r.ex)).map((/** @type {Routine & { emoji?: string }} */ r) => {
    const { emoji, ...rest } = r
    const icon = r.icon ?? emoji
    return {
      ...rest,
      ...(icon !== undefined ? { icon } : {}),
      ex: r.ex.filter(e => {
        const ok = !!e && !!e.id && (known.has(e.id) || catalogue.has(e.id))
        if (!ok) dropped++
        return ok
      })
    }
  })
  return {
    name: String(data.name || '').trim(),
    unit: typeof data.unit === 'string' ? sanitizeUnit(data.unit) : null,
    routines,
    week: data.week || {},
    customEx,
    dropped,
    routineCount: routines.length,
    exerciseCount: routines.reduce((n, r) => n + r.ex.length, 0),
    scheduledDays: WEEK_ORDER.filter(d => data.week?.[d]).length
  }
}

/**
 * Merge a parsed Plan bundle into Profile `s`.
 * @param {Profile} s
 * @param {{ unit: Unit | null, routines: Routine[], week: Record<string, string>, customEx: CustomExercise[] }} bundle
 * @param {{ schedule?: boolean }} [options]
 * @returns {{ routines: number }}
 */
export function mergePlan(s, bundle, { schedule } = {}) {
  const catalogue = catalogueOfProfile(s)
  s.customEx = s.customEx || []
  const unit = sanitizeUnit(s.unit)
  const fileUnit = bundle.unit || unit
  /** @type {Record<string, string>} */
  const exIdMap = {}
  bundle.customEx.forEach(c => {
    const same = s.customEx.find(x => (x.name || '').toLowerCase() === (c.name || '').toLowerCase() && x.bodyPart === c.bodyPart)
    if (same) { exIdMap[c.id] = same.id; return }
    const nid = uid()
    exIdMap[c.id] = nid
    s.customEx = [...s.customEx, customExRecord({ ...c, id: nid }, { dropEmpty: true })]
  })
  /** @type {Record<string, string>} */
  const ridMap = {}
  bundle.routines.forEach((/** @type {Routine & { emoji?: string }} */ r) => {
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


/**
 * @typedef {{ name: string, part: string, line: string }} PrintedExercise
 * @typedef {{ name: string, count: string, groups: PrintedExercise[][] }} PrintedRoutine
 * @typedef {{ day: string, routine: string | null }} PrintedDay
 * @typedef {{ owner: string, date: string, week: PrintedDay[], routines: PrintedRoutine[] }} PlanPrintData
 */

/**
 * The content of the printed Plan: what the print and Save-as-PDF view shows, without markup.
 * @param {Profile} S - Profile state with `routines`, `week`, and `unit`; routines without exercises are omitted.
 * @param {string} [owner] - Owner name for the byline; falsy omits it.
 * @returns {PlanPrintData} Week schedule rows Monday first (`routine` null on a rest day), and each
 *   Routine's exercises grouped into superset groups: a Superset is one group of several exercises.
 */
export function planPrintData(S, owner) {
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
