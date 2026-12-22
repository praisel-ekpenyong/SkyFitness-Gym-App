// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { printPlan } from './print-plan.ts'
import { EXDB } from '../lib/exercises.ts'

const BENCH = EXDB.find(e => e.bodyPart === 'chest' && e.eq === 'barbell')?.id || '0025'
const profile = () => ({
  unit: 'kg',
  routines: [{ id: 'r1', name: 'Chest Day', ex: [{ id: BENCH, sets: 3, reps: 8, weight: 60 }] }],
  week: { 1: 'r1' },
})

let fake
let appended

function installFake({ readyState = 'complete', printImpl } = {}) {
  const doc = { readyState, open: vi.fn(), write: vi.fn(), close: vi.fn() }
  const win = { document: doc, focus: vi.fn(), print: printImpl || vi.fn(), onafterprint: null }
  const ifr = {
    style: {},
    setAttribute: vi.fn(),
    remove: vi.fn(),
    contentWindow: win,
    onload: null,
  }
  fake = { ifr, doc, win }
  appended = null
  vi.spyOn(document, 'createElement').mockReturnValue(ifr)
  vi.spyOn(document.body, 'appendChild').mockImplementation(el => { appended = el })
  return fake
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('printPlan', () => {
  it('writes the plan into a hidden iframe and prints it once the document is ready', () => {
    const { ifr, doc, win } = installFake()

    printPlan(profile(), 'Alex')

    expect(document.createElement).toHaveBeenCalledWith('iframe')
    expect(appended).toBe(ifr)
    expect(ifr.setAttribute).toHaveBeenCalledWith('aria-hidden', 'true')
    expect(ifr.style.cssText).toContain('position:fixed')
    expect(ifr.style.cssText).toContain('width:0')
    expect(doc.open).toHaveBeenCalledTimes(1)
    expect(doc.close).toHaveBeenCalledTimes(1)
    const written = doc.write.mock.calls[0][0]
    expect(written).toContain('Weekly Training Plan')
    expect(written).toContain('Chest Day')
    expect(written).toContain('Alex')

    expect(win.print).not.toHaveBeenCalled()
    vi.advanceTimersByTime(119)
    expect(win.print).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(win.focus).toHaveBeenCalledTimes(1)
    expect(win.print).toHaveBeenCalledTimes(1)
    expect(ifr.remove).not.toHaveBeenCalled()

    win.onafterprint()
    expect(ifr.remove).toHaveBeenCalledTimes(1)
  })

  it('waits for the iframe load event when the document is not yet complete', () => {
    const { ifr, win } = installFake({ readyState: 'loading' })

    printPlan(profile(), 'Alex')
    vi.advanceTimersByTime(1000)
    expect(win.print).not.toHaveBeenCalled()

    ifr.onload()
    vi.advanceTimersByTime(119)
    expect(win.print).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(win.print).toHaveBeenCalledTimes(1)
  })

  it('removes the iframe after a minute if afterprint never fires', () => {
    const { ifr, win } = installFake()

    printPlan(profile(), 'Alex')
    vi.advanceTimersByTime(120)
    expect(win.print).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(59999)
    expect(ifr.remove).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(ifr.remove).toHaveBeenCalledTimes(1)
  })

  it('removes the iframe when printing fails instead of leaving it behind', () => {
    const { ifr } = installFake({ printImpl: vi.fn(() => { throw new Error('no printer') }) })

    printPlan(profile(), 'Alex')
    expect(() => vi.advanceTimersByTime(120)).not.toThrow()
    expect(ifr.remove).toHaveBeenCalledTimes(1)
  })

  it('bails out and cleans up if the iframe window is gone by print time', () => {
    const { ifr } = installFake()

    printPlan(profile(), 'Alex')
    ifr.contentWindow = null
    expect(() => vi.advanceTimersByTime(120)).not.toThrow()
    expect(ifr.remove).toHaveBeenCalledTimes(1)
  })

  it('does not throw from cleanup when the iframe is already gone', () => {
    const { ifr, win } = installFake()
    ifr.remove.mockImplementation(() => { throw new Error('already removed') })

    printPlan(profile(), 'Alex')
    vi.advanceTimersByTime(120)
    expect(() => win.onafterprint()).not.toThrow()
  })
})
