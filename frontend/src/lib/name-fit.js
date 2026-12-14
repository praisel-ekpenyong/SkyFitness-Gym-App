/** @type {Record<string, number>} */
const EM = {
  A: .5, B: .482, C: .505, D: .503, E: .452, F: .395, G: .532, H: .504, I: .243, J: .426, K: .501, L: .411, M: .677,
  N: .508, O: .543, P: .472, Q: .543, R: .498, S: .454, T: .458, U: .495, V: .473, W: .703, X: .487, Y: .48, Z: .463,
  0: .427, 1: .361, 2: .417, 3: .424, 4: .414, 5: .426, 6: .427, 7: .38, 8: .415, 9: .427,
  '-': .24, '/': .271, '&': .534, "'": .199, '.': .212, ',': .212,
}
const OTHER = .7
const MARGIN = 1.02

/** @param {string} word */
export function wordEm(word) {
  let em = 0
  for (const ch of word.toUpperCase()) {
    const base = ch.normalize('NFD')[0]
    em += EM[base] ?? OTHER
  }
  return em * MARGIN
}

export const NAME_MEDIA = {
  phone: '(max-width: 699px)',
  tablet: '(min-width: 700px) and (max-width: 999px)',
  desktop: '(min-width: 1000px)',
}

/** @typedef {{ column: number, full: number, px: number[] }} NameBreakpoint */
/** @typedef {{ steps: string[], longName?: number, at: Record<string, NameBreakpoint> & { phone: NameBreakpoint } }} NameLayout */

/** @type {{ hero: NameLayout, card: NameLayout }} */
export const NAME_LAYOUTS = {
  hero: {
    steps: ['poster', 's', 'xs', 'xxs'], longName: 20,
    at: {
      phone: { column: 148, full: 296, px: [56, 44, 34, 28] },
      tablet: { column: 312, full: 604, px: [56, 44, 34, 28] },
      desktop: { column: 168, full: 326, px: [68, 56, 44, 34] },
    },
  },
  card: {
    steps: ['heading'],
    at: {
      phone: { column: 203, full: 302, px: [28] },
      tablet: { column: 430, full: 626, px: [28] },
      desktop: { column: 206, full: 306, px: [28] },
    },
  },
}

/**
 * @param {string} name
 * @param {NameLayout} layout
 * @returns {{ step: string, stacked: string[] }}
 */
export function fitName(name, layout) {
  const text = String(name || '').trim()
  const longest = Math.max(0, ...text.split(/\s+/).map(wordEm))
  const first = layout.longName != null && text.length > layout.longName && layout.steps.length > 1 ? 1 : 0
  const phone = layout.at.phone
  /** @param {number} width */
  const fits = width => {
    for (let i = first; i < layout.steps.length; i++) if (longest * phone.px[i] <= width) return i
    return -1
  }
  let i = fits(phone.column)
  if (i < 0) i = fits(phone.full)
  if (i < 0) i = layout.steps.length - 1
  const stacked = Object.keys(layout.at).filter(k => longest * layout.at[k].px[i] > layout.at[k].column)
  return { step: layout.steps[i], stacked }
}

/** @param {{ stacked: string[] }} fit */
export const stackClasses = fit => fit.stacked.map(k => ' name-stacked-' + k).join('')
