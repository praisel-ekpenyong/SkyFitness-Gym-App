/**
 * The Active workout interface: `act` changes it, while `activeWorkoutView` and `activeEntriesView` read it.
 * Everything else under lib/active-* is internal to this seam (ADR 0032).
 */
export { activeWorkoutView, activeEntriesView } from './session-view.js'
export { act, pinOf } from './active-act.js'

/** @typedef {import('./active-act.js').ActiveCommand} ActiveCommand */
