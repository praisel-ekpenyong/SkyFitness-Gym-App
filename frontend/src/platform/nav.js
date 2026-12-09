/** @type {(to: string) => unknown} */
let _nav = () => {}
/**
 * @param {(to: string) => unknown} fn
 * @returns {void}
 */
export const setNav = fn => { _nav = fn }
/**
 * @param {string} to
 * @returns {void}
 */
export const nav = to => { _gate(() => { void _nav(to) }) }

/** @type {(run: () => void) => void} */
const passThrough = run => run()
let _gate = passThrough
/**
 * @param {(run: () => void) => void} gate
 * @returns {() => void}
 */
export const setNavGate = gate => {
  _gate = gate
  return () => { if (_gate === gate) _gate = passThrough }
}
