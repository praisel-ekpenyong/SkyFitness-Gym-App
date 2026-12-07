/**
 * Reports the locale tag number and date formatting follow.
 * @returns {string} Always `en-GB`.
 */
export const dateLocale = () => 'en-GB'

/**
 * Fills `{0}`, `{1}`… in one pass, so an argument that holds lifter text (a Routine's name)
 * lands as typed instead of being substituted again. Sky is English only (ADR 0003): the
 * English source string is the output.
 * @param {string} s English source string.
 * @param {...unknown} args Placeholder values.
 * @returns {string} The filled string.
 */
export function t(s, ...args) {
  return s.replace(/\{(\d+)\}/g, (m, i) => (Number(i) < args.length ? String(args[Number(i)]) : m))
}
