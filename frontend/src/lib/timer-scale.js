/**
 * @param {number} left
 * @param {number} total
 * @returns {number}
 */
export function timerFraction(left, total) {
  return total > 0 ? Math.max(0, Math.min(1, left / total)) : 0
}
