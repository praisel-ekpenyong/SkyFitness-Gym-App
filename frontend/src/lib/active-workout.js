/**
 * The Active workout interface: `act` changes it, `sessionView` reads it.
 * Everything else under lib/active-* is internal to this seam (ADR 0032).
 */
export { sessionView } from './session-view.js'
export { act, pinOf } from './active-act.js'

/** @typedef {import('./active-act.js').ActiveCommand} ActiveCommand */
