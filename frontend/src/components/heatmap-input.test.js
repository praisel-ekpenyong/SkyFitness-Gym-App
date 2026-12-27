import { describe, expect, it } from 'vitest'
import { dayAfterKey, nearestDay } from './heatmap-input.ts'

describe('nearestDay', () => {
  const spots = [{ day: 'mon', x: 10, y: 10 }, { day: 'wed', x: 10, y: 38 }]

  it('picks the trained day closest to the finger', () => {
    expect(nearestDay(spots, 12, 20, 22)).toBe('mon')
    expect(nearestDay(spots, 12, 30, 22)).toBe('wed')
  })

  it('picks a day exactly at the reach and nothing past it', () => {
    expect(nearestDay(spots, 32, 10, 22)).toBe('mon')
    expect(nearestDay(spots, 33, 10, 22)).toBeNull()
    expect(nearestDay([], 10, 10, 22)).toBeNull()
  })
})

describe('dayAfterKey', () => {
  const days = ['a', 'b', 'c']

  it.each([
    ['ArrowLeft', 'b', 'a'], ['ArrowUp', 'b', 'a'], ['ArrowRight', 'b', 'c'], ['ArrowDown', 'b', 'c'],
    ['Home', 'c', 'a'], ['End', 'a', 'c'], ['ArrowLeft', 'a', 'a'], ['ArrowRight', 'c', 'c'], ['Tab', 'b', null],
  ])('%s from %s gives %s', (key, from, next) => {
    expect(dayAfterKey(key, days, from)).toBe(next)
  })
})
