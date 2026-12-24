const EM: Record<string, number> = {
  A: .9, B: .819, C: .902, D: .891, E: .763, F: .715, G: .939, H: .874, I: .316, J: .527, K: .816, L: .7, M: 1.199,
  N: .848, O: .912, P: .794, Q: .912, R: .813, S: .834, T: .796, U: .85, V: .905, W: 1.297, X: .901, Y: .954, Z: .831,
  0: .912, 1: .479, 2: .787, 3: .825, 4: .857, 5: .812, 6: .834, 7: .722, 8: .867, 9: .835,
  '-': .484, '/': .591, '&': .897, "'": .25, '.': .285, ',': .286,
}
const OTHER = .95
const MARGIN = 1.02

function wordEm(word: string) {
  let em = 0
  for (const ch of word.toUpperCase()) {
    const base = ch.normalize('NFD')[0]
    em += EM[base] ?? OTHER
  }
  return em * MARGIN
}

interface NameLayout { width: number, steps: Record<string, number>, longFrom?: number[] }

export const NAME_LAYOUTS = {
  hero: { width: 312, steps: { hero: 88, poster: 64, open: 56, display: 44, title: 32 }, longFrom: [20] },
  exercise: { width: 312, steps: { display: 44, title: 32, heading: 24 }, longFrom: [21, 34] },
  card: { width: 272, steps: { title: 32, heading: 24 }, longFrom: [18] },
  load: { width: 188, steps: { poster: 64, open: 56, display: 44, title: 32 } },
  reps: { width: 122, steps: { poster: 64, open: 56, display: 44, title: 32 } },
} satisfies Record<string, NameLayout>

export function fitName(name: string, layout: NameLayout): string {
  const text = name.trim()
  const longest = Math.max(0, ...text.split(/\s+/).map(wordEm))
  const skipped = (layout.longFrom ?? []).filter(length => text.length >= length).length
  const steps = Object.entries(layout.steps).slice(skipped)
  const fit = steps.find(([, px]) => longest * px <= layout.width) ?? steps[steps.length - 1]
  return 'fit-' + fit[0]
}
