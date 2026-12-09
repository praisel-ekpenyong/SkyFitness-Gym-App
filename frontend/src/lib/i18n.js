/** @returns {string} */
export const dateLocale = () => 'en-GB'

/**
 * @param {string} s
 * @param {...unknown} args
 * @returns {string}
 */
export function t(s, ...args) {
  return s.replace(/\{(\d+)\}/g, (m, i) => (Number(i) < args.length ? String(args[Number(i)]) : m))
}
