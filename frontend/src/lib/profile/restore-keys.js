import { DEF } from './def.js'

const NOT_RESTORED = new Set(['active'])

const LEGACY_RESTORE_KEYS = ['streakRule', 'showRir']

export const RESTORE_TOP_KEYS = [
  ...Object.keys(DEF).filter(key => !NOT_RESTORED.has(key)),
  ...LEGACY_RESTORE_KEYS.filter(key => !Object.hasOwn(DEF, key)),
]
