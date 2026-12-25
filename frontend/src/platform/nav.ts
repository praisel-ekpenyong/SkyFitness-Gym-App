type Navigate = (to: string, options?: { replace?: boolean, state?: unknown }) => unknown

let _nav: Navigate = () => {}
export const setNav = (fn: Navigate): void => { _nav = fn }
export const nav = (...args: Parameters<Navigate>): void => { _gate(() => { void _nav(...args) }) }

const passThrough: (run: () => void) => void = run => run()
let _gate = passThrough
export const setNavGate = (gate: (run: () => void) => void): (() => void) => {
  _gate = gate
  return () => { if (_gate === gate) _gate = passThrough }
}

export function cameFrom(state: unknown, fallback: string): string {
  const from = state && typeof state === 'object' && 'from' in state ? state.from : null
  return typeof from === 'string' ? from : fallback
}
