import { describe, expect, it } from 'vitest'
import { goalDeltaColor } from './goal-delta-color.js'

describe('goalDeltaColor', () => {
  it('maps toward and away to the accent and red text tokens', () => {
    expect(goalDeltaColor('toward', 1)).toBe('var(--acc-text)')
    expect(goalDeltaColor('away', -1)).toBe('var(--red-text)')
  })

  it('maps neutral to a dim label with no delta and the label with a delta but no goal', () => {
    expect(goalDeltaColor('neutral', 0)).toBe('var(--label-2)')
    expect(goalDeltaColor('neutral', 2)).toBe('var(--label)')
  })
})
