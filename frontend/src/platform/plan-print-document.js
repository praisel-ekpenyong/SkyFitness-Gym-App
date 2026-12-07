import { t } from '../lib/i18n.js'
import { planPrintData } from '../lib/plan-share.js'

/** @typedef {import('../lib/types.js').Profile} Profile */
/** @typedef {import('../lib/plan-share.js').PlanPrintData} PlanPrintData */
/** @typedef {import('../lib/plan-share.js').PrintedRoutine} PrintedRoutine */

/** @param {unknown} str @returns {string} */
const esc = str => String(str == null ? '' : str)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// The printed page is a standalone document outside the app, so it carries its own
// fixed light palette instead of the app's theme tokens.
const STYLE = `  @page { margin: 16mm 15mm; }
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
`

/** @param {PrintedRoutine} r @returns {string} */
function routineHTML(r) {
  const rows = r.groups.map(group => {
    const items = group.map(e => {
      const part = e.part ? `<span class="part">${esc(e.part)}</span>` : ''
      return `<div class="ex"><div class="ex-n">${esc(e.name)}${part}</div><div class="ex-s">${esc(e.line)}</div></div>`
    }).join('')
    return group.length > 1
      ? `<div class="ss"><div class="ss-tag">${esc(t('Superset'))}</div><div class="ss-items">${items}</div></div>`
      : items
  }).join('')
  return `<section class="routine">
    <div class="r-head"><h2>${esc(r.name)}</h2><span class="r-count">${esc(r.count)}</span></div>
    <div class="ex-list">${rows || `<div class="ex empty">${esc(t('No exercises yet.'))}</div>`}</div>
  </section>`
}

/** @param {PlanPrintData['week']} week @returns {string} */
function weekHTML(week) {
  const rows = week.map(({ day, routine }) => {
    const val = routine != null ? esc(routine) : `<span class="rest">${esc(t('Rest'))}</span>`
    return `<div class="w-row"><div class="w-day">${esc(day)}</div><div class="w-r">${val}</div></div>`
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
  const plan = planPrintData(S, owner)
  const body = plan.routines.length
    ? plan.routines.map(routineHTML).join('')
    : `<p class="none">${esc(t('No routines yet.'))}</p>`
  const sub = [plan.owner, plan.date].filter(Boolean).map(esc).join(' · ')
  return `<!doctype html><html><head><meta charset="utf-8">
<title>${esc(t('Weekly Training Plan'))}</title>
<style>
${STYLE}</style></head>
<body><div class="doc">
  <header>
    <div class="kicker">Sky</div>
    <h1>${esc(t('Weekly Training Plan'))}</h1>
    ${sub ? `<div class="sub">${sub}</div>` : ''}
  </header>
  <h3 class="block">${esc(t('Week schedule'))}</h3>
  ${weekHTML(plan.week)}
  <h3 class="block">${esc(t('Routines'))}</h3>
  ${body}
  <footer>${esc(t('Made with Sky'))}</footer>
</div></body></html>`
}
