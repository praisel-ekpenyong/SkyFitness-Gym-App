/**
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export const sliderPercent = (value, min, max) => Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100))

/**
 * @param {number} clientX
 * @param {number} left
 * @param {number} width
 * @param {number} min
 * @param {number} max
 * @param {number} step
 * @returns {number}
 */
export function sliderValueAtX(clientX, left, width, min, max, step) {
  const f = Math.min(1, Math.max(0, (clientX - left) / width))
  const raw = min + f * (max - min)
  const snapped = Math.round(raw / step) * step
  return Math.min(max, Math.max(min, Math.round(snapped * 1000) / 1000))
}

/**
 * @param {number} value
 * @param {number} delta
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export const sliderSteppedValue = (value, delta, min, max) =>
  Math.min(max, Math.max(min, Math.round((value + delta) * 1000) / 1000))
