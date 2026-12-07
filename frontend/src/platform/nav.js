/** @type {(to: string) => unknown} */
let _nav = () => {}
/**
 * Registers the router navigate function for views and non-component modules to call.
 * @param {(to: string) => unknown} fn - Navigate function accepting a destination; replaces the previous registration.
 * @returns {void} Nothing; stores the function as a side effect.
 */
export const setNav = fn => { _nav = fn }
/**
 * Navigates to a route through the registered router function.
 * @param {string} to - Destination passed straight to the registered navigate.
 * @returns {void} Nothing; the navigation may be deferred behind a pending sheet-close rewind.
 */
export const nav = to => { _gate(() => { void _nav(to) }) }

/** @type {(run: () => void) => void} */
const passThrough = run => run()
let _gate = passThrough
/**
 * Registers the gate every `nav` call runs through (the sheet-history Module holds route
 * changes while a sheet-close rewind is pending).
 * @param {(run: () => void) => void} gate - Runs the route change now or later.
 * @returns {() => void} Unregisters this gate only.
 */
export const setNavGate = gate => {
  _gate = gate
  return () => { if (_gate === gate) _gate = passThrough }
}
