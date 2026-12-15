import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fitName, stackClasses, NAME_LAYOUTS, NAME_MEDIA } from './name-fit.js'

const css = file => readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../styles', file), 'utf8')

describe('fitName per layout', () => {
  it('keeps "Push Day" beside the map on every layout', () => {
    expect(fitName('Push Day', NAME_LAYOUTS.hero)).toEqual({ step: 'poster', stacked: [] })
    expect(fitName('Push Day', NAME_LAYOUTS.card)).toEqual({ step: 'heading', stacked: [] })
  })

  it('measures a padded name by its words, not its padding', () => {
    expect(fitName('            Push Day            ', NAME_LAYOUTS.hero)).toEqual({ step: 'poster', stacked: [] })
  })

  it('stacks a name only on the layouts where its longest word cannot sit beside the map', () => {
    expect(fitName('Upper Body Hypertrophy', NAME_LAYOUTS.hero)).toEqual({ step: 's', stacked: ['phone', 'desktop'] })
    expect(fitName('Supercompensation Block', NAME_LAYOUTS.card)).toEqual({ step: 'heading', stacked: ['phone', 'desktop'] })
  })

  it('stacks on a desktop a word that fits its phone step but not the larger desktop size', () => {
    expect(fitName('Deadlifts', NAME_LAYOUTS.hero)).toEqual({ step: 'xs', stacked: ['desktop'] })
    expect(fitName('Shoulders', NAME_LAYOUTS.hero)).toEqual({ step: 'xxs', stacked: [] })
  })

  it('names one class per stacked layout', () => {
    expect(stackClasses({ stacked: [] })).toBe('')
    expect(stackClasses({ stacked: ['phone', 'desktop'] })).toBe(' name-stacked-phone name-stacked-desktop')
  })
})

describe('fitName digit widths', () => {
  const layoutAt = column => ({ steps: ['roomy', 'tight'], at: { phone: { column, full: column, px: [1000, 500] } } })

  it('fits 1 at a width 8 and 0 cannot use, because 1 is narrower in the font', () => {
    const layout = layoutAt(400)
    expect(fitName('1', layout)).toEqual({ step: 'roomy', stacked: [] })
    expect(fitName('8', layout).step).toBe('tight')
    expect(fitName('0', layout).step).toBe('tight')
  })

  it('places 7 between 400 and 370 at 1000px, where 1 still fits', () => {
    expect(fitName('7', layoutAt(400)).step).toBe('roomy')
    expect(fitName('7', layoutAt(370)).step).toBe('tight')
    expect(fitName('1', layoutAt(370)).step).toBe('roomy')
  })

  it('places each remaining glyph at its measured width at 1000px', () => {
    const measured = [
      ['G', .532], ['J', .426], ['Q', .543], ['V', .473], ['W', .703], ['X', .487], ['Z', .463],
      ['2', .417], ['3', .424], ['4', .414], ['5', .426], ['6', .427], ['9', .427],
      ['-', .24], ['/', .271], ['&', .534], ["'", .199], ['.', .212], [',', .212],
      ['é', .452], ['€', .7],
    ]
    for (const [ch, em] of measured) {
      const width = em * 1.02 * 1000
      const below = Number.isInteger(width) ? width - 1 : Math.floor(width)
      expect(fitName(ch, layoutAt(Math.ceil(width))).step, ch).toBe('roomy')
      expect(fitName(ch, layoutAt(below)).step, ch).toBe('tight')
    }
  })

  it('fits a word that exactly fills the column, without stacking', () => {
    const layout = { steps: ['roomy', 'tight'], at: { phone: { column: 969, full: 969, px: [2500, 1250] } } }
    expect(fitName('7', layout)).toEqual({ step: 'roomy', stacked: [] })
    expect(fitName('', layoutAt(0))).toEqual({ step: 'roomy', stacked: [] })
  })

  it('falls back to the full width, then to the last step', () => {
    const fullOnly = { steps: ['big', 'mid', 'small'], at: { phone: { column: 50, full: 120, px: [100, 90, 80] } } }
    expect(fitName('11', fullOnly).step).toBe('big')
    expect(fitName('WWWW', fullOnly).step).toBe('small')
  })

  it('starts a long name one step down only past the long-name length', () => {
    const layout = { steps: ['big', 'mid', 'small'], longName: 5, at: { phone: { column: 10000, full: 10000, px: [100, 90, 80] } } }
    expect(fitName('12345', layout).step).toBe('big')
    expect(fitName('123456', layout).step).toBe('mid')
    const noLongName = { steps: ['big', 'mid'], at: { phone: { column: 10000, full: 10000, px: [100, 90] } } }
    expect(fitName('123456789', noLongName).step).toBe('big')
  })
})

describe('the stacked layout in CSS', () => {
  const blocks = text => {
    const out = []
    const re = /@media\s*([^{]+)\{/g
    let m
    while ((m = re.exec(text))) {
      let depth = 1, i = re.lastIndex
      while (depth && i < text.length) { if (text[i] === '{') depth++; else if (text[i] === '}') depth--; i++ }
      out.push({ media: m[1].trim(), body: text.slice(re.lastIndex, i) })
    }
    return out
  }
  const cases = [['hero', 'home.css', '.home-hero-body'], ['card', 'screens.css', '.rt-card']]
  const BREAKPOINTS = ['phone', 'tablet', 'desktop']

  for (const [layout, file, selector] of cases) {
    it(`${selector} stacks inside each layout's media range only`, () => {
      const media = blocks(css(file))
      expect(Object.keys(NAME_LAYOUTS[layout].at)).toEqual(BREAKPOINTS)
      for (const name of BREAKPOINTS) {
        const rule = `${selector}.name-stacked-${name}`
        const holders = media.filter(b => b.body.includes(rule)).map(b => b.media)
        expect(holders, rule).toEqual([NAME_MEDIA[name]])
      }
      expect(css(file)).not.toMatch(new RegExp(selector.replace('.', '\\.') + '\\.stack\\b'))
    })
  }
})
