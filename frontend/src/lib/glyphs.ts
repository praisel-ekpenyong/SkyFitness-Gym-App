export const DEFAULT_GLYPH = 'figureStrength'

export const GLYPH_GROUPS = [
  { key: 'Strength',  items: ['figureStrength', 'arm', 'abs', 'legs', 'pullup'] },
  { key: 'Equipment', items: ['dumbbell', 'barbell', 'kettlebell', 'plate', 'machine'] },
  { key: 'Cardio',    items: ['figureRun', 'bike', 'swim', 'boxing', 'timer'] },
  { key: 'Recovery',  items: ['stretch', 'moon', 'heart', 'flame', 'bolt'] },
] as const

type Glyph = (typeof GLYPH_GROUPS)[number]['items'][number]
type LegacyGlyph = Glyph | 'target' | 'trophy' | 'medal' | 'star' | 'crown' | 'shield'

export const GLYPH_LABELS: Record<string, string> = {
  figureStrength: 'Figure strength', arm: 'Arm', abs: 'Abs', legs: 'Legs', pullup: 'Pull-up',
  dumbbell: 'Dumbbell', barbell: 'Barbell', kettlebell: 'Kettlebell', plate: 'Weight plate', machine: 'Machine',
  figureRun: 'Running', bike: 'Cycling', swim: 'Swimming', boxing: 'Boxing', timer: 'Timer',
  stretch: 'Stretching', moon: 'Moon', heart: 'Heart', flame: 'Flame', bolt: 'Lightning',
}

const LEGACY: Record<string, LegacyGlyph> = {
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

export function glyphOf<Name extends string = never>(v: string | undefined, iconNames: readonly Name[] = []): Name | LegacyGlyph {
  if (!v) return DEFAULT_GLYPH
  const icon = iconNames.find(name => name === v)
  if (icon) return icon
  if (LEGACY[v]) return LEGACY[v]
  const base = [...v].filter(c => c !== '️' && c !== '‍')[0]
  return (base && LEGACY[base]) || DEFAULT_GLYPH
}
