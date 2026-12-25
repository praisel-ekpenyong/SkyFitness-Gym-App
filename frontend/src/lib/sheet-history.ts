interface SheetHistoryEntry { sheetId: string, openedHref: string, backEligible: boolean, locked: boolean }
export interface SheetDescriptor { id: string, locked?: boolean, asks?: boolean }
interface SheetHistoryState { sheetIds: string[], entries: SheetHistoryEntry[], pendingProgrammaticPops: number }
export type SheetHistoryAction = { type: 'sheets-changed', sheets: SheetDescriptor[], href: string } | { type: 'pop', sheets: SheetDescriptor[], href: string } | { type: 'rewind-timeout' }
export type SheetHistoryEffect = { type: 'push' } | { type: 'rewind', count: number } | { type: 'close', id: string } | { type: 'ask', id: string }

export function createSheetHistoryState(): SheetHistoryState {
  return {
    sheetIds: [],
    entries: [],
    pendingProgrammaticPops: 0,
  }
}

function drainTombstones(entries: SheetHistoryEntry[], href: string): number {
  let count = 0
  while (entries.length > 0) {
    const top = entries[entries.length - 1]
    if (top.backEligible || top.openedHref !== href) break
    entries.pop()
    count++
  }
  return count
}

export function consumesBack(state: SheetHistoryState): boolean {
  return state.pendingProgrammaticPops > 0 || state.entries.length > 0
}

export function isProgrammaticRewindPending(state: SheetHistoryState): boolean {
  return state.pendingProgrammaticPops > 0
}

export function backRewindsHistory(state: SheetHistoryState): boolean {
  if (isProgrammaticRewindPending(state)) return false
  const top = state.entries[state.entries.length - 1]
  return !!top && !top.locked
}

const heldOpen = (top: SheetDescriptor): SheetHistoryEffect[] =>
  (top.asks ? [{ type: 'push' }, { type: 'ask', id: top.id }] : [{ type: 'push' }])

function popIsTopSheet(popped: SheetHistoryEntry | undefined, top: SheetDescriptor | undefined): boolean {
  return !!popped?.backEligible && top?.id === popped.sheetId
}

export function transitionSheetHistory(state: SheetHistoryState, action: SheetHistoryAction): { state: SheetHistoryState; effects: SheetHistoryEffect[] } {
  if (action.type === 'sheets-changed') {
    const sheetIds = action.sheets.map(sheet => sheet.id)
    const nextIds = new Set(sheetIds)
    const previousIds = new Set(state.sheetIds)
    const closedIds = state.sheetIds.filter(id => !nextIds.has(id))
    const openedSheets = action.sheets.filter(sheet => !previousIds.has(sheet.id))
    const entries = state.entries.map(entry => ({
      ...entry,
      backEligible: closedIds.includes(entry.sheetId) ? false : entry.backEligible,
    }))
    for (const sheet of openedSheets) {
      entries.push({ sheetId: sheet.id, openedHref: action.href, backEligible: true, locked: !!sheet.locked })
    }

    const rewind = closedIds.length ? drainTombstones(entries, action.href) : 0
    const effects: SheetHistoryEffect[] = openedSheets.map(() => ({ type: 'push' }))
    if (rewind > 0) effects.push({ type: 'rewind', count: rewind })
    return {
      state: {
        sheetIds,
        entries,
        pendingProgrammaticPops: state.pendingProgrammaticPops + (rewind > 0 ? 1 : 0),
      },
      effects,
    }
  }

  if (action.type === 'pop') {
    if (state.pendingProgrammaticPops > 0) {
      return {
        state: { ...state, pendingProgrammaticPops: state.pendingProgrammaticPops - 1 },
        effects: [],
      }
    }
    if (state.entries.length === 0) return { state, effects: [] }

    const popped = state.entries[state.entries.length - 1]
    const top = action.sheets[action.sheets.length - 1]
    const entries = state.entries.slice(0, -1)
    const effects: SheetHistoryEffect[] = []
    if (popIsTopSheet(popped, top)) {
      if (top.locked) return { state, effects: heldOpen(top) }
      effects.push({ type: 'close', id: top.id })
    }
    const rewind = drainTombstones(entries, action.href)
    if (rewind > 0) effects.push({ type: 'rewind', count: rewind })
    return {
      state: {
        ...state,
        entries,
        pendingProgrammaticPops: state.pendingProgrammaticPops + (rewind > 0 ? 1 : 0),
      },
      effects,
    }
  }

  if (action.type === 'rewind-timeout') {
    if (state.pendingProgrammaticPops === 0) return { state, effects: [] }
    return { state: { ...state, pendingProgrammaticPops: 0 }, effects: [] }
  }

  throw new TypeError('Unknown sheet history action')
}
