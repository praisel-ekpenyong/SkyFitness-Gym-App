/** @typedef {{ sheetId: string, openedHref: string, backEligible: boolean, locked: boolean }} SheetHistoryEntry */
/** @typedef {{ id: string, locked?: boolean }} SheetDescriptor */
/** @typedef {{ sheetIds: string[], entries: SheetHistoryEntry[], pendingProgrammaticPops: number }} SheetHistoryState */
/** @typedef {{ type: 'sheets-changed', sheets: SheetDescriptor[], href: string } | { type: 'pop', sheets: SheetDescriptor[], href: string } | { type: 'rewind-timeout' }} SheetHistoryAction */
/** @typedef {{ type: 'push' } | { type: 'rewind', count: number } | { type: 'close', id: string }} SheetHistoryEffect */

/** @returns {SheetHistoryState} */
export function createSheetHistoryState() {
  return {
    sheetIds: [],
    entries: [],
    pendingProgrammaticPops: 0,
  }
}

/**
 * @param {SheetHistoryEntry[]} entries
 * @param {string} href
 * @returns {number}
 */
function drainTombstones(entries, href) {
  let count = 0
  while (entries.length > 0) {
    const top = entries[entries.length - 1]
    if (top.backEligible || top.openedHref !== href) break
    entries.pop()
    count++
  }
  return count
}

/**
 * @param {SheetHistoryState} state
 * @returns {boolean}
 */
export function consumesBack(state) {
  return state.pendingProgrammaticPops > 0 || state.entries.length > 0
}

/**
 * @param {SheetHistoryState} state
 * @returns {boolean}
 */
export function isProgrammaticRewindPending(state) {
  return state.pendingProgrammaticPops > 0
}

/**
 * @param {SheetHistoryState} state
 * @returns {boolean}
 */
export function backRewindsHistory(state) {
  if (isProgrammaticRewindPending(state)) return false
  const top = state.entries[state.entries.length - 1]
  return !!top && !top.locked
}

/**
 * @param {SheetHistoryEntry | undefined} popped
 * @param {SheetDescriptor | undefined} top
 * @returns {boolean}
 */
function popIsTopSheet(popped, top) {
  return !!popped?.backEligible && top?.id === popped.sheetId
}

/**
 * @param {SheetHistoryState} state
 * @param {SheetHistoryAction} action
 * @returns {{ state: SheetHistoryState, effects: SheetHistoryEffect[] }}
 */
export function transitionSheetHistory(state, action) {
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
    /** @type {SheetHistoryEffect[]} */
    const effects = openedSheets.map(() => ({ type: 'push' }))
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
    /** @type {SheetHistoryEffect[]} */
    const effects = []
    if (popIsTopSheet(popped, top)) {
      if (top.locked) return { state, effects: [{ type: 'push' }] }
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
