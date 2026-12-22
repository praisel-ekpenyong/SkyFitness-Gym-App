let _nav: (to: string) => unknown = () => {}
export const setNav = (fn: (to: string) => unknown): void => { _nav = fn }
export const nav = (to: string): void => { _gate(() => { void _nav(to) }) }

const passThrough: (run: () => void) => void = run => run()
let _gate = passThrough
export const setNavGate = (gate: (run: () => void) => void): (() => void) => {
  _gate = gate
  return () => { if (_gate === gate) _gate = passThrough }
}
