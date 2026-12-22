export const EFFECT_TYPES = ['rest:start', 'rest:stop', 'hold:start', 'hold:stop', 'sound:set', 'sound:finish', 'notice', 'open-finish'] as const
export type EffectType = typeof EFFECT_TYPES[number]
