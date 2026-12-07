/**
 * Maps the goal-delta meaning from `deltaTowardGoal` to a colour token.
 * A zero delta reads dimmer than a non-zero delta with no goal.
 *
 * @param {'toward' | 'away' | 'neutral'} meaning
 * @param {number | null | undefined} delta
 * @returns {string} CSS colour token.
 */
export function goalDeltaColor(meaning, delta) {
  if (meaning === 'toward') return 'var(--acc-text)'
  if (meaning === 'away') return 'var(--red-text)'
  return delta ? 'var(--label)' : 'var(--label-2)'
}
