
import { catalogueOf } from './catalogue.js'
import { cleanNote, ownRest, pickTargetFields } from './workout-model.js'
import { plannedMode } from './set-row.js'
import { uid, exCount, exLine } from './format.js'
import { todayISO, DAYN } from './dates.js'
import { t } from './i18n-core.js'
import { sanitizeUnit, targetIn, profileUnit } from './units.js'
import { actRoutine } from './routines.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Routine} Routine */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./types.js').CustomExercise} CustomExercise */
/** @typedef {import('./types.js').Unit} Unit */
/** @typedef {import('./catalogue.js').Catalogue} Catalogue */

const PLAN_FMT = 1
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]

/** @param {string[] | string | null | undefined} sm @returns {string[] | null} */
function normalizeSm(sm) {
  if (sm == null || sm === '') return null
  return Array.isArray(sm) ? sm : [sm]
}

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
  if (!o.sg) delete o.sg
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
  const catalogue = catalogueOf(S.customEx)
  const routines = (S.routines || []).map(r => ({
    id: r.id, name: r.name, emoji: r.emoji, ...(r.prog ? { prog: r.prog } : {}), ex: (r.ex || []).map(e => cleanEx(e, catalogue))
  }))
  const usedIds = new Set(routines.flatMap(r => r.ex.map(e => e.id)))
  const customEx = (S.customEx || [])
    .filter(c => usedIds.has(c.id))
    .map(c => {
      const sm = normalizeSm(c.sm)
      return {
        id: c.id,
        n: c.n,
        bp: c.bp,
        ...(c.tg ? { tg: c.tg } : {}),
        ...(sm ? { sm } : {}),
        ...(c.desc ? { desc: c.desc } : {}),
        ...(c.eq ? { eq: c.eq } : {}),
        ...(c.custom ? { custom: c.custom } : {}),
      }
    })
  /** @type {Record<string, string>} */
  const week = {}
  WEEK_ORDER.forEach(d => { if (S.week?.[d]) week[d] = S.week[d] })
  return { sky_plan: PLAN_FMT, exported: todayISO(), name: name || '', unit: sanitizeUnit(S.unit), week, routines, customEx }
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
  const customEx = (Array.isArray(data.customEx) ? data.customEx : []).filter((/** @type {CustomExercise} */ c) => c && c.id)
  const known = new Set(customEx.map(c => c.id))
  let dropped = 0
  /** @type {Routine[]} */
  const routines = data.routines.filter((/** @type {Routine} */ r) => r && Array.isArray(r.ex)).map((/** @type {Routine} */ r) => ({
    ...r,
    ex: r.ex.filter(e => {
      const ok = !!e && !!e.id && (known.has(e.id) || catalogue.has(e.id))
      if (!ok) dropped++
      return ok
    })
  }))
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
  s.customEx = s.customEx || []
  const unit = sanitizeUnit(s.unit)
  const fileUnit = bundle.unit || unit
  /** @type {Record<string, string>} */
  const exIdMap = {}
  bundle.customEx.forEach(c => {
    const same = s.customEx.find(x => (x.n || '').toLowerCase() === (c.n || '').toLowerCase() && x.bp === c.bp)
    if (same) { exIdMap[c.id] = same.id; return }
    const nid = uid()
    exIdMap[c.id] = nid
    const sm = normalizeSm(c.sm)
    s.customEx = [...s.customEx, {
      id: nid,
      n: c.n,
      bp: c.bp,
      ...(c.tg ? { tg: c.tg } : {}),
      ...(sm ? { sm } : {}),
      ...(c.desc ? { desc: c.desc } : {}),
      eq: c.eq || 'custom',
      custom: true,
    }]
  })
  /** @type {Record<string, string>} */
  const ridMap = {}
  bundle.routines.forEach(r => {
    const ex = (r.ex || []).map(e => ({ ...targetIn(e, fileUnit, unit), id: (e.id && exIdMap[e.id]) || e.id }))
    const { result } = actRoutine(s, { type: 'import', routine: { name: r.name || t('Shared routine'), emoji: r.emoji, prog: r.prog, ex } })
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


/** @param {unknown} str @returns {string} */
const esc = str => String(str == null ? '' : str)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** @param {Target[]} ex @returns {Target[][]} */
function units(ex) {
  /** @type {Target[][]} */
  const out = []
  ex.forEach((e, i) => {
    const prev = ex[i - 1]
    if (i > 0 && e.sg && prev?.sg === e.sg) out[out.length - 1].push(e)
    else out.push([e])
  })
  return out
}

/** @param {Routine} r @param {Unit} unit @param {Catalogue} catalogue @returns {string} */
function routineHTML(r, unit, catalogue) {
  const rows = units(r.ex).map(u => {
    const items = u.map(e => {
      const ex = catalogue.get(e.id)
      const name = ex ? ex.n : t('Unknown exercise')
      const part = ex && ex.bp && ex.bp !== 'cardio' ? `<span class="part">${esc(ex.bp)}</span>` : ''
      return `<div class="ex"><div class="ex-n">${esc(name)}${part}</div><div class="ex-s">${esc(exLine(e, unit, catalogue))}</div></div>`
    }).join('')
    return u.length > 1
      ? `<div class="ss"><div class="ss-tag">${esc(t('Superset'))}</div><div class="ss-items">${items}</div></div>`
      : items
  }).join('')
  const count = exCount(r.ex.length)
  return `<section class="routine">
    <div class="r-head"><h2>${esc(r.name)}</h2><span class="r-count">${esc(count)}</span></div>
    <div class="ex-list">${rows || `<div class="ex empty">${esc(t('No exercises yet.'))}</div>`}</div>
  </section>`
}

/** @param {Profile} S @returns {string} */
function weekHTML(S) {
  const rows = WEEK_ORDER.map(d => {
    const r = S.routines.find(x => x.id === S.week?.[d])
    const val = r ? esc(r.name) : `<span class="rest">${esc(t('Rest'))}</span>`
    return `<div class="w-row"><div class="w-day">${esc(t(DAYN[d]))}</div><div class="w-r">${val}</div></div>`
  }).join('')
  return `<div class="week">${rows}</div>`
}

/**
 * Builds the full self-contained HTML document for the print and Save-as-PDF view.
 * @param {Profile} S - Profile state with `routines`, `week`, and `unit`; routines without exercises are omitted.
 * @param {string} [owner] - Owner name printed in the header; falsy omits the byline.
 * @returns {string} Complete standalone HTML page with inline styles.
 */
export function planPrintHTML(S, owner) {
  const unit = profileUnit(S)
  const catalogue = catalogueOf(S.customEx)
  const routines = (S.routines || []).filter(r => r.ex && r.ex.length)
  const body = routines.length
    ? routines.map(r => routineHTML(r, unit, catalogue)).join('')
    : `<p class="none">${esc(t('No routines yet.'))}</p>`
  const sub = [owner, todayISO()].filter(Boolean).map(esc).join(' · ')
  return `<!doctype html><html><head><meta charset="utf-8">
<title>${esc(t('Weekly Training Plan'))}</title>
<style>
  @page { margin: 16mm 15mm; }
  * { box-sizing: border-box; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body {
    margin: 0; color: #16181d; background: #fff;
    font: 14px/1.5 -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    font-variant-numeric: tabular-nums;
  }
  .doc { max-width: 720px; margin: 0 auto; }
  header { border-bottom: 2px solid #16181d; padding-bottom: 12px; margin-bottom: 20px; }
  header .kicker { font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: #6a7a3a; font-weight: 600; }
  header h1 { font-size: 27px; letter-spacing: -.02em; margin: 3px 0 0; }
  header .sub { color: #6b7180; font-size: 13px; margin-top: 4px; }

  h3.block { font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: #5a6272; margin: 0 0 8px; font-weight: 600; }

  .week { border: 1px solid #e4e6ec; border-radius: 10px; overflow: hidden; margin-bottom: 26px; break-inside: avoid; page-break-inside: avoid; }
  .w-row { display: flex; align-items: baseline; padding: 8px 14px; border-top: 1px solid #eef0f4; }
  .w-row:first-child { border-top: 0; }
  .w-day { width: 116px; font-weight: 600; color: #16181d; flex: none; }
  .w-r { text-transform: capitalize; }
  .rest, .w-r .rest { color: #5a6272; text-transform: none; }

  .routine { break-inside: avoid; page-break-inside: avoid; margin-bottom: 20px; padding: 14px 16px; border: 1px solid #e4e6ec; border-radius: 12px; }
  .r-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; border-bottom: 1px solid #eef0f4; padding-bottom: 8px; margin-bottom: 8px; break-after: avoid; page-break-after: avoid; }
  .r-head h2 { font-size: 18px; letter-spacing: -.01em; margin: 0; text-transform: capitalize; }
  .r-count { font-size: 12px; color: #5a6272; white-space: nowrap; }

  .ex-list { display: flex; flex-direction: column; }
  .ex { display: flex; align-items: baseline; justify-content: space-between; gap: 14px; padding: 6px 0; break-inside: avoid; page-break-inside: avoid; }
  .ex + .ex, .ss + .ex, .ex + .ss { border-top: 1px solid #f2f3f6; }
  .ex-n { text-transform: capitalize; font-weight: 500; }
  .ex-n .part { text-transform: capitalize; color: #5a6272; font-weight: 400; font-size: 12px; margin-left: 8px; }
  .ex-s { color: #3d424e; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .ex.empty, .none { color: #5a6272; }

  .ss { break-inside: avoid; page-break-inside: avoid; border: 1px solid #e4e6ec; border-radius: 8px; padding: 8px 12px; margin: 6px 0; background: #fafafc; }
  .ss-tag { font-size: 10px; letter-spacing: .08em; text-transform: uppercase; color: #55662a; font-weight: 600; margin-bottom: 2px; }
  .ss .ex:first-of-type { padding-top: 2px; }

  footer { margin-top: 26px; padding-top: 10px; border-top: 1px solid #eef0f4; color: #5a6272; font-size: 11px; text-align: center; }
</style></head>
<body><div class="doc">
  <header>
    <div class="kicker">Sky</div>
    <h1>${esc(t('Weekly Training Plan'))}</h1>
    ${sub ? `<div class="sub">${sub}</div>` : ''}
  </header>
  <h3 class="block">${esc(t('Week schedule'))}</h3>
  ${weekHTML(S)}
  <h3 class="block">${esc(t('Routines'))}</h3>
  ${body}
  <footer>${esc(t('Made with Sky'))}</footer>
</div></body></html>`
}
