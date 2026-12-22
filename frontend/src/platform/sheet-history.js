import { backRewindsHistory, createSheetHistoryState, consumesBack, isProgrammaticRewindPending, transitionSheetHistory } from '../lib/sheet-history.ts'

/** @typedef {{ id: string, locked?: boolean }} SheetDescriptor */
/** @typedef {{
  subscribe: (handler: (sheets: SheetDescriptor[]) => void) => () => void,
  getSheets: () => SheetDescriptor[],
  closeSheet: (id: string) => void
}} SheetsAdapter */
/** @typedef {{
  href: () => string,
  push: () => void,
  rewind: (count: number) => void,
  onPop: (handler: () => void) => () => void
}} BrowserHistoryAdapter */
/** @typedef {{ install: (handle: () => boolean) => () => void }} BackAdapter */
/** @typedef {{ install: (gate: (run: () => void) => void) => () => void }} NavAdapter */
/** @typedef {{ sheets: SheetsAdapter, history: BrowserHistoryAdapter, back: BackAdapter, nav: NavAdapter }} SheetHistoryHost */

const REWIND_WAIT_MS = 500
/** @typedef {import('../lib/sheet-history.ts').SheetHistoryAction} SheetHistoryTransition */
/** @typedef {import('../lib/sheet-history.ts').SheetHistoryEffect} SheetHistoryEffect */

/**
 * @param {SheetHistoryHost} host
 * @returns {() => void}
 */
export function createSheetHistory(host) {
  let state = createSheetHistoryState()
  let disposed = false
  /** @type {Array<() => void>} */
  let held = []
  /** @type {SheetHistoryEffect[]} */
  let heldEffects = []
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let heldTimer
  let rewindInFlight = false
  let flushingEffects = false

  const flushHeld = () => {
    clearTimeout(heldTimer)
    heldTimer = undefined
    const runs = held
    held = []
    for (const run of runs) run()
  }
  const onTimeout = () => {
    heldTimer = undefined
    if (!disposed) apply({ type: 'rewind-timeout' })
  }
  const syncTimer = () => {
    if (disposed) return
    if (held.length === 0 && heldEffects.length === 0) {
      clearTimeout(heldTimer)
      heldTimer = undefined
      return
    }
    if (heldTimer === undefined) heldTimer = setTimeout(onTimeout, REWIND_WAIT_MS)
  }
  const gate = (/** @type {() => void} */ run) => {
    if (disposed || !isProgrammaticRewindPending(state)) { run(); return }
    held.push(run)
    syncTimer()
  }

  /** @param {SheetHistoryEffect} effect */
  const runEffect = effect => {
    if (effect.type === 'push') host.history.push()
    else if (effect.type === 'rewind') { rewindInFlight = true; host.history.rewind(effect.count) }
    else if (effect.type === 'close') host.sheets.closeSheet(effect.id)
    else throw new TypeError('Unknown sheet history effect')
  }
  const flushHeldEffects = () => {
    if (flushingEffects || disposed) return
    flushingEffects = true
    try {
      while (!rewindInFlight) {
        const effect = heldEffects.shift()
        if (!effect) break
        runEffect(effect)
      }
    } finally { flushingEffects = false }
  }

  /** @param {SheetHistoryTransition} action */
  const apply = action => {
    const pendingBefore = isProgrammaticRewindPending(state)
    const result = transitionSheetHistory(state, action)
    state = result.state
    if ((action.type === 'pop' && pendingBefore) || action.type === 'rewind-timeout') rewindInFlight = false
    for (const effect of result.effects) {
      if (effect.type === 'close') runEffect(effect)
      else if (rewindInFlight || heldEffects.length > 0) heldEffects.push(effect)
      else runEffect(effect)
    }
    flushHeldEffects()
    if (held.length > 0 && !isProgrammaticRewindPending(state)) flushHeld()
    syncTimer()
  }

  const onSheetsChanged = () => {
    apply({ type: 'sheets-changed', sheets: host.sheets.getSheets(), href: host.history.href() })
  }
  const onPop = () => {
    apply({ type: 'pop', sheets: host.sheets.getSheets(), href: host.history.href() })
  }
  const onBack = () => {
    if (disposed) return false
    if (isProgrammaticRewindPending(state)) return true
    const consumed = consumesBack(state)
    if (consumed && backRewindsHistory(state)) host.history.rewind(1)
    return consumed
  }

  const unsubscribeSheets = host.sheets.subscribe(onSheetsChanged)
  const unsubscribePop = host.history.onPop(onPop)
  const unregisterBack = host.back.install(onBack)
  const unregisterNav = host.nav.install(gate)
  onSheetsChanged()

  return () => {
    if (disposed) return
    disposed = true
    heldEffects = []
    rewindInFlight = false
    unsubscribeSheets()
    unsubscribePop()
    unregisterBack()
    unregisterNav()
    flushHeld()
  }
}
