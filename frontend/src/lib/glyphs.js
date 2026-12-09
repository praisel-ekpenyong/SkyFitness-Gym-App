export const DEFAULT_GLYPH = 'figureStrength'

export const GLYPH_GROUPS = [
  { key: 'Strength',  items: ['figureStrength', 'arm', 'abs', 'legs', 'pullup'] },
  { key: 'Equipment', items: ['dumbbell', 'barbell', 'kettlebell', 'plate', 'machine'] },
  { key: 'Cardio',    items: ['figureRun', 'bike', 'swim', 'boxing', 'timer'] },
  { key: 'Recovery',  items: ['stretch', 'moon', 'heart', 'flame', 'bolt'] },
]

/** @type {Record<string, string>} */
export const GLYPH_LABELS = {
  figureStrength: 'Figure strength', arm: 'Arm', abs: 'Abs', legs: 'Legs', pullup: 'Pull-up',
  dumbbell: 'Dumbbell', barbell: 'Barbell', kettlebell: 'Kettlebell', plate: 'Weight plate', machine: 'Machine',
  figureRun: 'Running', bike: 'Cycling', swim: 'Swimming', boxing: 'Boxing', timer: 'Timer',
  stretch: 'Stretching', moon: 'Moon', heart: 'Heart', flame: 'Flame', bolt: 'Lightning',
}

/** @type {Record<string, string>} */
const LEGACY = {
  '💪': 'arm', '🦾': 'arm', '🫸': 'figureStrength', '🫷': 'pullup',
  '🏋️': 'dumbbell', '🏋': 'dumbbell', '🏋️‍♀️': 'dumbbell',
  '🦵': 'legs', '🍑': 'legs',
  '🔥': 'flame', '⚡': 'bolt', '💥': 'bolt', '🧨': 'bolt', '😤': 'flame',
  '🏃': 'figureRun', '🏃‍♀️': 'figureRun', '🚴': 'bike', '🏊': 'swim',
  '🤸': 'stretch', '🧘': 'stretch', '🧘‍♀️': 'stretch',
  '🥊': 'boxing', '🧗': 'pullup', '⛰️': 'figureRun', '🏔️': 'figureRun', '🚀': 'bolt',
  '🎯': 'target', '🏆': 'trophy', '🥇': 'medal', '⭐': 'star', '🌟': 'star',
  '👑': 'crown', '🛡️': 'shield', '⚔️': 'shield', '❤️‍🔥': 'heart',
  '🦍': 'kettlebell', '🐂': 'barbell', '🐻': 'kettlebell', '🦁': 'boxing',
  '🐺': 'figureRun', '🦈': 'swim', '🤖': 'machine',
}

/**
 * @param {string} v
 * @param {string[]} [iconNames=[]]
 * @returns {string}
 */
export function glyphOf(v, iconNames = []) {
  if (!v) return DEFAULT_GLYPH
  if (iconNames.includes(v)) return v
  if (LEGACY[v]) return LEGACY[v]
  const base = [...v].filter(c => c !== '️' && c !== '‍')[0]
  return (base && LEGACY[base]) || DEFAULT_GLYPH
}
