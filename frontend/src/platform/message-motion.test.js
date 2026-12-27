// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMessageMotion } from './message-motion.ts'

const AWAY = 56
let el, onGone, motion

const shift = () => Number(/translateY\((-?[\d.e-]+)px\)/.exec(el.style.transform)?.[1])
const lessMotion = on => { vi.stubGlobal('matchMedia', () => ({ matches: on })) }

beforeEach(() => {
  vi.useFakeTimers()
  lessMotion(false)
  el = document.createElement('div')
  Object.defineProperty(el, 'offsetHeight', { value: 44 })
  onGone = vi.fn()
  motion = createMessageMotion(el, onGone)
})
afterEach(() => { motion.stop(); vi.unstubAllGlobals(); vi.useRealTimers() })

const arrive = edge => { motion.show(edge); vi.advanceTimersByTime(1500) }

describe('a message moving', () => {
  it('comes from the edge it sits by, and leaves the same way', () => {
    motion.show('bottom')
    expect(shift()).toBe(AWAY)
    expect(el.style.opacity).toBe('0')
    vi.advanceTimersByTime(1500)
    expect(shift()).toBe(0)
    expect(el.style.opacity).toBe('1')
    motion.leave('bottom')
    vi.advanceTimersByTime(1500)
    expect(shift()).toBe(AWAY)
    expect(onGone).toHaveBeenCalledTimes(1)
  })

  it('comes from above over a sheet', () => {
    motion.show('top')
    expect(shift()).toBe(-AWAY)
    vi.advanceTimersByTime(1500)
    expect(shift()).toBe(0)
  })

  it('turns around from where it is', () => {
    arrive('bottom')
    motion.leave('bottom')
    vi.advanceTimersByTime(100)
    const caught = shift()
    expect(caught).toBeGreaterThan(0)
    expect(caught).toBeLessThan(AWAY)
    motion.show('bottom')
    vi.advanceTimersByTime(16)
    expect(Math.abs(shift() - caught)).toBeLessThan(8)
    vi.advanceTimersByTime(1500)
    expect(shift()).toBe(0)
    expect(onGone).not.toHaveBeenCalled()
  })

  it('comes in again at the top when a sheet opens under it', () => {
    arrive('bottom')
    motion.show('top')
    expect(shift()).toBe(-AWAY)
    vi.advanceTimersByTime(1500)
    expect(shift()).toBe(0)
  })

  it('only fades for a lifter who asked for less motion', () => {
    lessMotion(true)
    motion.show('bottom')
    expect(el.style.transform).toBe('none')
    expect(el.style.opacity).toBe('0')
    vi.advanceTimersByTime(1500)
    expect(el.style.transform).toBe('none')
    expect(el.style.opacity).toBe('1')
  })
})

describe('a message under a finger', () => {
  it('follows the finger out, and resists being pulled in', () => {
    arrive('bottom')
    motion.grab(100, 0)
    motion.drag(118, 100)
    expect(shift()).toBe(18)
    motion.drag(60, 200)
    expect(shift()).toBeLessThan(0)
    expect(shift()).toBeGreaterThan(-40)
  })

  it('stays put when let go near its place, and springs back', () => {
    arrive('bottom')
    motion.grab(100, 0)
    motion.drag(110, 100)
    expect(motion.drop(400)).toBe(false)
    vi.advanceTimersByTime(1500)
    expect(shift()).toBe(0)
  })

  it('leaves on a short flick or a long slow pull', () => {
    arrive('bottom')
    motion.grab(100, 0)
    motion.drag(115, 20)
    expect(motion.drop(24), 'flick').toBe(true)
    vi.advanceTimersByTime(1500)
    motion.grab(100, 2000)
    motion.drag(135, 2500)
    expect(motion.drop(3000), 'pull').toBe(true)
  })

  it('leaves upwards over a sheet, not downwards', () => {
    arrive('top')
    motion.grab(100, 0)
    motion.drag(140, 20)
    expect(motion.drop(24)).toBe(false)
    vi.advanceTimersByTime(1500)
    motion.grab(100, 2000)
    motion.drag(70, 2020)
    expect(motion.drop(2024)).toBe(true)
  })

  it('can be caught on its way in without a jump', () => {
    motion.show('bottom')
    vi.advanceTimersByTime(100)
    const caught = shift()
    motion.grab(300, 0)
    motion.drag(300, 10)
    expect(shift()).toBeCloseTo(caught)
  })

  it('lets go of a message that left by itself', () => {
    arrive('bottom')
    motion.grab(100, 0)
    motion.leave('bottom')
    motion.drag(90, 10)
    expect(motion.drop(20)).toBe(false)
    vi.advanceTimersByTime(1500)
    expect(onGone).toHaveBeenCalledTimes(1)
  })
})
