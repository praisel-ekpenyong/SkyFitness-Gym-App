/**
 * @param {unknown} v
 * @returns {string | null}
 */
export function sanitizeDisplayName(v) {
  if (v == null) return null
  const s = String(v).trim().replace(/\s+/g, ' ')
  if (!s) return null
  return s.slice(0, 24)
}
