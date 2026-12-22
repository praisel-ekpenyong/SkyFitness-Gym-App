
export const muscleKey = (value: unknown): string => String(value || '').toLowerCase().trim()

export const DELT_HEADS = ['front-delts', 'side-delts', 'rear-delts']

const PLAIN_SHOULDERS = new Set(['shoulders', 'deltoids', 'delts'])

export const isPlainShoulders = (value: unknown): boolean => PLAIN_SHOULDERS.has(muscleKey(value))
