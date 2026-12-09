
/**
 * @param {unknown} v
 * @returns {v is Record<string, unknown>}
 */
export const isRecord = v => !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * @template T
 * @param {T} o
 * @returns {T}
 */
export function cloneProfile(o) {
  if (typeof structuredClone === 'function') {
    try { return structuredClone(o) } catch {}
  }
  return JSON.parse(JSON.stringify(o))
}
