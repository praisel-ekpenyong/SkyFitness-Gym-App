import { describe, expect, it } from 'vitest'
import { lineEm, longestWordEm } from './name-fit.ts'

describe('lineEm', () => {
  it('measures one line as its words and the spaces between them', () => {
    expect(lineEm('Push Day')).toBeCloseTo(.794 + .85 + .834 + .874 + .23 + .891 + .9 + .954, 3)
  })

  it('measures a padded name by its words, not its padding', () => {
    expect(lineEm('            Push Day            ')).toBe(lineEm('Push Day'))
    expect(lineEm('Push    Day')).toBe(lineEm('Push Day'))
  })

  it('ignores case, since the heading is set in capitals', () => {
    expect(lineEm('push day')).toBe(lineEm('PUSH DAY'))
  })

  it('takes the widest line of the best break when it may wrap', () => {
    expect(lineEm('Push Day', 2)).toBe(lineEm('Push'))
    expect(lineEm('Upper Body Hypertrophy', 3)).toBe(lineEm('Hypertrophy'))
    expect(lineEm('Upper Body Hypertrophy', 2)).toBe(Math.max(lineEm('Upper Body'), lineEm('Hypertrophy')))
  })

  it('balances the lines instead of filling the first one', () => {
    expect(lineEm('One Two Three Four', 2)).toBe(Math.max(lineEm('One Two'), lineEm('Three Four')))
  })

  it('never breaks inside a word, hyphens included', () => {
    expect(lineEm('Posterior-chain', 3)).toBe(lineEm('Posterior-chain'))
  })

  it('knows 1 is narrower than 8 and 0', () => {
    expect(lineEm('1111')).toBeLessThan(lineEm('8888'))
    expect(lineEm('1111')).toBeLessThan(lineEm('0000'))
  })

  it('measures an accented letter as its plain one, and an unknown sign as a full em', () => {
    expect(lineEm('Développé')).toBe(lineEm('Developpe'))
    expect(lineEm('€€')).toBe(2)
  })

  it('never goes under one em, so a short or empty name cannot blow up', () => {
    expect(lineEm('1')).toBe(1)
    expect(lineEm('')).toBe(1)
    expect(lineEm(undefined)).toBe(1)
  })
})

describe('longestWordEm', () => {
  it('measures the widest word a heading must hold without breaking it', () => {
    expect(longestWordEm('Upper Body Hypertrophy')).toBeCloseTo(lineEm('Hypertrophy'), 3)
    expect(longestWordEm('Posterior-chain')).toBeLessThan(lineEm('Posterior-chain'))
  })

  it('stops shrinking for a word no readable size can hold', () => {
    expect(longestWordEm('Schrägbankbrustpressmaschine')).toBe(14)
  })

  it('never goes under one em', () => {
    expect(longestWordEm('')).toBe(1)
  })
})
