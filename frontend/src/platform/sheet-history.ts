import { backRewindsHistory, createSheetHistoryState, consumesBack, isProgrammaticRewindPending, transitionSheetHistory } from '../lib/sheet-history.ts'
import type { SheetDescriptor, SheetHistoryAction, SheetHistoryEffect } from '../lib/sheet-history.ts'

interface SheetsAdapter {
  subscribe: (handler: (sheets: SheetDescriptor[]) => void) => () => void
  getSheets: () => SheetDescriptor[]
  closeSheet: (id: string) => void
  dismissSheet?: (id: string) => void
}
interface BrowserHistoryAdapter {
  href: () => string
  push: () => void
  rewind: (count: number) => void
  onPop: (handler: () => void) => () => void
}
interface BackAdapter { install: (handle: () => boolean) => () => void }
interface NavAdapter { install: (gate: (run: () => void) => void) => () => void }
interface SheetHistoryHost { sheets: SheetsAdapter, history: BrowserHistoryAdapter, back: BackAdapter, nav: NavAdapter }

const REWIND_WAIT_MS = 500

export function createSheetHistory(host: SheetHistoryHost): () => void {
  let state = createSheetHistoryState()
  let disposed = false
  let held: Array<() => void> = []
  let heldEffects: SheetHistoryEffect[] = []
  let heldTimer: ReturnType<typeof setTimeout> | undefined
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
  const gate = (run: () => void) => {
    if (disposed || !isProgrammaticRewindPending(state)) { run(); return }
    held.push(run)
    syncTimer()
  }

  const runEffect = (effect: SheetHistoryEffect) => {
    if (effect.type === 'push') host.history.push()
    else if (effect.type === 'rewind') { rewindInFlight = true; host.history.rewind(effect.count) }
    else if (effect.type === 'close') host.sheets.closeSheet(effect.id)
    else if (effect.type === 'ask') host.sheets.dismissSheet?.(effect.id)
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

  const apply = (action: SheetHistoryAction) => {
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
