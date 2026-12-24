import { describe, expect, it } from 'vitest'
import { readTokens } from '../test/design-css.js'
import { fitName, NAME_LAYOUTS } from './name-fit.ts'

const layoutAt = width => ({ width, steps: { roomy: 1000, tight: 500 } })

describe('fitName per layout', () => {
  it('sets a short name at the largest step and a long word lower', () => {
    expect(fitName('Push Day', NAME_LAYOUTS.hero)).toBe('fit-hero')
    expect(fitName('Shoulders', NAME_LAYOUTS.hero)).toBe('fit-title')
    expect(fitName('Push Day', NAME_LAYOUTS.card)).toBe('fit-title')
    expect(fitName('Supercompensation Block', NAME_LAYOUTS.card)).toBe('fit-heading')
  })

  it('measures a padded name by its words, not its padding', () => {
    expect(fitName('            Push Day            ', NAME_LAYOUTS.hero)).toBe('fit-hero')
  })

  it('steps an exercise name down as it gets longer', () => {
    expect(fitName('barbell bench press', NAME_LAYOUTS.exercise)).toBe('fit-display')
    expect(fitName('barbell romanian deadlift', NAME_LAYOUTS.exercise)).toBe('fit-title')
    expect(fitName('dumbbell one arm triceps extension (on bench)', NAME_LAYOUTS.exercise)).toBe('fit-heading')
  })

  it('shrinks a weight of 100 or more with a half so it cannot reach the reps', () => {
    expect(fitName('97.5', NAME_LAYOUTS.load)).toBe('fit-poster')
    expect(fitName('102.5', NAME_LAYOUTS.load)).toBe('fit-open')
    expect(fitName('', NAME_LAYOUTS.reps)).toBe('fit-poster')
  })

  it('names only sizes tokens.css has, at the size it gives them', () => {
    const { base } = readTokens()
    for (const { steps } of Object.values(NAME_LAYOUTS)) {
      for (const [step, px] of Object.entries(steps)) expect(base[`--fs-${step}`], step).toBe(px + 'px')
    }
  })
})

describe('fitName widths', () => {
  it('fits 1 at a width 8 and 0 cannot use, because 1 is narrower in the font', () => {
    expect(fitName('1', layoutAt(600))).toBe('fit-roomy')
    expect(fitName('8', layoutAt(600))).toBe('fit-tight')
    expect(fitName('0', layoutAt(600))).toBe('fit-tight')
  })

  it('fits a word that exactly fills the width', () => {
    expect(fitName('W', layoutAt(1323))).toBe('fit-roomy')
    expect(fitName('W', layoutAt(1322))).toBe('fit-tight')
  })

  it('reads an accented letter as its base letter and an unknown one as a wide guess', () => {
    expect(fitName('é', layoutAt(779))).toBe('fit-roomy')
    expect(fitName('é', layoutAt(778))).toBe('fit-tight')
    expect(fitName('€', layoutAt(970))).toBe('fit-roomy')
    expect(fitName('€', layoutAt(968))).toBe('fit-tight')
  })

  it('falls back to the last step', () => {
    expect(fitName('WWWWWWWW', layoutAt(100))).toBe('fit-tight')
  })
})
