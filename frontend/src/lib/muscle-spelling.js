
/**
 * @param {*} value
 * @returns {string}
 */
export const muscleKey = value => String(value || '').toLowerCase().trim()

export const DELT_HEADS = ['front-delts', 'side-delts', 'rear-delts']

const PLAIN_SHOULDERS = new Set(['shoulders', 'deltoids', 'delts'])

/**
 * @param {*} value
 * @returns {boolean}
 */
export const isPlainShoulders = value => PLAIN_SHOULDERS.has(muscleKey(value))
