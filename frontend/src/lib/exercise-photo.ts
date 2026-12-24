const MACHINES = new Set(['cable', 'leverage machine', 'smith machine', 'sled machine', 'assisted'])
const BARS = new Set(['barbell', 'ez barbell', 'olympic barbell', 'trap bar'])
const FREE = new Set(['body weight', 'band', 'resistance band', 'rope', 'stability ball', 'bosu ball', 'roller', 'wheel roller'])

export function exercisePhoto(eq: string | undefined, mode: string): 'treadmill' | 'plank' | 'barbell' | 'pulldown' | 'pullup' | 'dumbbell' {
  if (mode === 'cardio') return 'treadmill'
  if (mode === 'time') return 'plank'
  if (!eq || FREE.has(eq)) return 'pullup'
  if (BARS.has(eq)) return 'barbell'
  return MACHINES.has(eq) ? 'pulldown' : 'dumbbell'
}
