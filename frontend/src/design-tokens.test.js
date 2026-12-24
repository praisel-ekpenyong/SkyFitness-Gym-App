import { describe, expect, it } from 'vitest'
import { colourOf, contrast, hexOf, hueGap, okHue, readTokens } from './test/design-css.js'

const tokens = readTokens()
const SURFACES = ['--bg', '--bg-el', '--surface', '--surface-2', '--surface-3']
const INKS = ['--label', '--label-2', '--label-3']
const TEXT = 4.5

const colour = name => colourOf(`var(${name})`, tokens.base)

function pairFailures(fgs, bgs, min, rule) {
  const out = []
  for (const fg of fgs) for (const bg of bgs) {
    const f = colour(fg), b = colour(bg)
    const r = contrast(f, b)
    if (r < min) out.push(`${fg} ${hexOf(f)} on ${bg} ${hexOf(b)} is ${r.toFixed(2)}:1, needs ${min}:1. ${rule}`)
  }
  return out
}

describe('G1 colour tokens (styles/tokens.css)', () => {
  it('declares one dark theme and one accent, pinning its value', () => {
    expect(tokens.base['--acc'].toLowerCase(), 'The accent is #e4ff1a. This pinned value is the test oracle.').toBe('#e4ff1a')
    expect(tokens.scopes, 'tokens.css holds one :root rule: no light theme and no accent choice.').toEqual([':root'])
    expect(tokens.base['color-scheme'] ?? tokens.css.match(/color-scheme:\s*([\w ]+);/)?.[1]).toBe('dark')
  })

  it('--label, --label-2 and --label-3 hold 4.5:1 on every surface', () => {
    const f = pairFailures(INKS, SURFACES, TEXT, 'words hold 4.5:1 on every surface they sit on.')
    expect(f, f.join('\n')).toEqual([])
  })

  it('--on-ink holds 4.5:1 on --ink', () => {
    const f = pairFailures(['--on-ink'], ['--ink'], TEXT, '--ink / --on-ink is the white key.')
    expect(f, f.join('\n')).toEqual([])
  })

  it('the accent carries an --on-acc label at 4.5:1, also while pressed', () => {
    const f = pairFailures(['--on-acc'], ['--acc', '--acc-2'], TEXT, 'the yellow key carries a black label.')
    expect(f, f.join('\n')).toEqual([])
  })

  it.each([
    ['--acc', 'the accent is also used as words.'],
    ['--red-text', '--red-text is the destructive colour as words.'],
  ])('%s holds 4.5:1 on every surface', (token, rule) => {
    const f = pairFailures([token], SURFACES, TEXT, rule)
    expect(f, f.join('\n')).toEqual([])
  })

  it('--acc holds 3:1 on the grounds a chart sits on', () => {
    const f = pairFailures(['--acc'], ['--bg', '--surface', '--surface-2'], 3, 'chart ink holds 3:1 (WCAG 1.4.11).')
    expect(f, f.join('\n')).toEqual([])
  })

  it('each surface step reads as a step (bg → surface → surface-2 → surface-3)', () => {
    const steps = [['--bg', '--surface'], ['--surface', '--surface-2'], ['--surface-2', '--surface-3']]
    const f = steps.flatMap(([lo, hi]) => {
      const a = colour(lo), b = colour(hi)
      const r = contrast(a, b)
      return r < 1.15 ? [`${lo} ${hexOf(a)} → ${hi} ${hexOf(b)} is ${r.toFixed(3)}:1, needs 1.15:1. Elevation is lightness: each step must read as a step.`] : []
    })
    expect(f, f.join('\n')).toEqual([])
  })

  it('the accent stays at least 20° of hue from --red', () => {
    expect(hueGap(okHue(colour('--acc')), okHue(colour('--red'))), 'the accent must never read as a warning.').toBeGreaterThanOrEqual(20)
  })
})
