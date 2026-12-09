/**
 * @param {'toward' | 'away' | 'neutral'} meaning
 * @param {number | null | undefined} delta
 * @returns {string}
 */
export function goalDeltaColor(meaning, delta) {
  if (meaning === 'toward') return 'var(--acc-text)'
  if (meaning === 'away') return 'var(--red-text)'
  return delta ? 'var(--label)' : 'var(--label-2)'
}
