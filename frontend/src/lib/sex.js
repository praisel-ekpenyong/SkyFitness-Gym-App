
/** @type {readonly ('male' | 'female')[]} */
export const SEXES = ['male', 'female']

/**
 * @param {unknown} value
 * @returns {'male'|'female'|null}
 */
export const cleanSex = value => (value === 'male' || value === 'female' ? value : null)
