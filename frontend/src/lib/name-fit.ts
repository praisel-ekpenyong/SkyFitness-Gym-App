const EM: Record<string, number> = {
  A: .9, B: .819, C: .902, D: .891, E: .763, F: .715, G: .939, H: .874, I: .316, J: .527, K: .816, L: .7, M: 1.199,
  N: .848, O: .912, P: .794, Q: .912, R: .813, S: .834, T: .796, U: .85, V: .905, W: 1.297, X: .901, Y: .954, Z: .831,
  0: .912, 1: .479, 2: .787, 3: .825, 4: .857, 5: .812, 6: .834, 7: .722, 8: .867, 9: .835,
  '-': .484, '/': .591, '&': .897, "'": .25, '.': .285, ',': .286,
}
export const NAME_MAX = 80
const WIDEST_EM = 20

const SPACE = .23
const OTHER = 1

function wordEm(word: string): number {
  let em = 0
  for (const ch of word.toUpperCase()) em += EM[ch.normalize('NFD')[0]] ?? OTHER
  return em
}

export const headingEm = (name: string, lines?: number): number => Math.min(WIDEST_EM, lineEm(name, lines))

const BREAKABLE_EM = 14

export const longestWordEm = (name: string): number => Math.min(BREAKABLE_EM, Math.max(1, ...name.split(/[\s-]+/).map(wordEm)))

export function lineEm(name: string, lines = 1): number {
  const words = String(name || '').trim().split(/\s+/).map(wordEm)
  const widest = (from: number, left: number): number => {
    let width = -SPACE
    let best = Infinity
    for (let to = from; to < words.length; to++) {
      width += SPACE + words[to]
      if (width >= best) break
      const rest = to + 1 === words.length ? 0 : left > 1 ? widest(to + 1, left - 1) : Infinity
      best = Math.min(best, Math.max(width, rest))
    }
    return best
  }
  return Math.max(1, Math.round(widest(0, lines) * 1000) / 1000)
}
