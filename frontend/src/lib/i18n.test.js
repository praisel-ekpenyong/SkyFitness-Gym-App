import { describe, it, expect } from 'vitest'
import { t } from './i18n.ts'

describe('t', () => {
  it('fills {0}, {1}… with its arguments', () => {
    expect(t('{0}: {1}', 'Monday', 'Push')).toBe('Monday: Push')
    expect(t('{0} sets', 3)).toBe('3 sets')
  })

  it('leaves a placeholder with no argument untouched, rather than printing undefined', () => {
    expect(t('{0} on {1}', 'Push')).toBe('Push on {1}')
    expect(t('{0}')).toBe('{0}')
  })

  it('fills a two-digit placeholder from the eleventh argument', () => {
    expect(t('{10}', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k')).toBe('k')
  })

  it('puts an argument in as written, even when it looks like a placeholder or a $ pattern', () => {
    expect(t('{0}: {1}', 'Day {1}', 'Rest')).toBe('Day {1}: Rest')
    expect(t('{0}, {1}', '$& legs', "$' arms")).toBe("$& legs, $' arms")
  })
})
