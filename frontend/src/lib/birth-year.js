
const MASTERS = [[40, 1.00], [45, 1.06], [50, 1.13], [55, 1.21], [60, 1.30], [65, 1.43], [70, 1.59], [75, 1.79], [80, 2.03]]

/**
 * @param {unknown} value
 * @param {number} now
 * @returns {number|null}
 */
export function cleanBirthYear(value, now) {
  const year = new Date(now).getFullYear()
  return typeof value === 'number' && Number.isInteger(value) && value >= 1000 && value <= 9999 && value <= year ? value : null
}

/**
 * @param {number|null} birthYear
 * @param {number} now
 * @returns {number}
 */
export function ageCoefficientOf(birthYear, now) {
  if (birthYear == null) return 1
  const age = new Date(now).getFullYear() - birthYear
  if (age < MASTERS[0][0]) return 1
  if (age >= MASTERS[MASTERS.length - 1][0]) return MASTERS[MASTERS.length - 1][1]
  const i = MASTERS.findIndex(([a]) => a > age) - 1
  const [a0, c0] = MASTERS[i]
  const [a1, c1] = MASTERS[i + 1]
  return c0 + ((age - a0) / (a1 - a0)) * (c1 - c0)
}
