import { describe, expect, it, vi } from 'vitest'
import { createSheetHistory } from './sheet-history.js'

const sheet = (id, locked = false) => ({ id, locked })

function harness(initial = [], { deferPops = false } = {}) {
  let sheets = initial
  const sheetListeners = new Set()
  let popHandler = null
  let handle = null
  let backInstalls = 0
  let queuedPops = 0
  let gate = run => run()
  const calls = { push: [], rewind: [], close: [] }

  const emitSheets = () => {
    for (const listener of [...sheetListeners]) listener(sheets)
  }

  const sheetsAdapter = {
    subscribe: listener => {
      sheetListeners.add(listener)
      return () => sheetListeners.delete(listener)
    },
    getSheets: () => sheets,
    closeSheet: id => {
      calls.close.push(id)
      sheets = sheets.filter(item => item.id !== id)
      emitSheets()
    },
  }

  const historyAdapter = {
    href: () => '#/workout',
    push: () => calls.push.push('entry'),
    rewind: count => {
      calls.rewind.push(count)
      if (deferPops) { queuedPops += 1; return }
      for (let i = 0; i < count; i++) popHandler?.()
    },
    onPop: listener => {
      popHandler = listener
      return () => { if (popHandler === listener) popHandler = null }
    },
  }

  const backAdapter = {
    install: listener => {
      backInstalls += 1
      handle = listener
      return () => { if (handle === listener) handle = null }
    },
  }

  const navAdapter = {
    install: g => {
      gate = g
      return () => { if (gate === g) gate = run => run() }
    },
  }

  const dispose = createSheetHistory({ sheets: sheetsAdapter, history: historyAdapter, back: backAdapter, nav: navAdapter })

  return {
    calls,
    dispose,
    navigate: run => gate(run),
    landPops: () => { const n = queuedPops; queuedPops = 0; for (let i = 0; i < n; i++) popHandler?.() },
    handle: () => handle?.(),
    pop: () => popHandler?.(),
    openSheets: next => { sheets = next; emitSheets() },
    closeSheet: id => sheetsAdapter.closeSheet(id),
    rawHandle: () => handle,
    rawGate: () => gate,
    sheetListenerCount: () => sheetListeners.size,
    backInstalls: () => backInstalls,
    hasPopListener: () => popHandler !== null,
    hasHandle: () => handle !== null,
  }
}

describe('createSheetHistory attach seam', () => {
  it('installs one Back handle at attach time and reports only whether a press was consumed', () => {
    const h = harness()
    expect(h.backInstalls()).toBe(1)
    expect(h.hasHandle()).toBe(true)
    expect(h.handle()).toBe(false)
    expect(h.calls.rewind).toEqual([])

    h.openSheets([sheet('goal')])
    expect(h.handle()).toBe(true)
    expect(h.calls.close).toEqual(['goal'])
    expect(h.calls.rewind).toEqual([1])
  })

  it('does not close a locked sheet, and keeps consuming its Back press', () => {
    const h = harness([sheet('confirm', true)])
    expect(h.handle()).toBe(true)
    expect(h.calls.close).toEqual([])
    expect(h.calls.rewind).toEqual([])
    expect(h.handle()).toBe(true)
  })

  it('absorbs a browser pop on a locked sheet by re-pushing its entry', () => {
    const h = harness([sheet('confirm', true)])
    expect(h.calls.push).toHaveLength(1)
    h.pop()
    expect(h.calls.close).toEqual([])
    expect(h.calls.push).toHaveLength(2)
    expect(h.calls.rewind).toEqual([])
    expect(h.handle()).toBe(true)
  })

  it('pushes once per opened sheet then rewinds once for drained tombstones', () => {
    const h = harness()
    h.openSheets([sheet('lower'), sheet('upper')])
    h.closeSheet('lower')
    expect(h.calls.push).toHaveLength(2)
    expect(h.calls.rewind).toEqual([])

    h.pop()
    expect(h.calls.close).toEqual(['lower', 'upper'])
    expect(h.calls.rewind).toEqual([1])
  })

  it('commits state before effects so a synchronous sheets re-entry cannot double-rewind', () => {
    const h = harness()
    h.openSheets([sheet('goal')])
    h.pop()
    expect(h.calls.close).toEqual(['goal'])
    expect(h.calls.rewind).toEqual([])
  })

  it('disposes idempotently, unsubscribing both listeners and unregistering only its own handle', () => {
    const h = harness()
    const other = harness()

    h.dispose()
    h.dispose()
    expect(h.hasHandle()).toBe(false)
    expect(h.sheetListenerCount()).toBe(0)
    expect(h.hasPopListener()).toBe(false)

    h.openSheets([sheet('ignored')])
    h.pop()
    expect(h.calls.push).toEqual([])
    expect(h.calls.close).toEqual([])

    expect(other.hasHandle()).toBe(true)
    other.openSheets([sheet('other')])
    other.pop()
    expect(other.calls.close).toEqual(['other'])
  })
})

describe('navigation requested while a close rewind is pending', () => {
  it('runs immediately when no rewind is pending', () => {
    const h = harness([sheet('goal')])
    const ran = []
    h.navigate(() => ran.push('now'))
    expect(ran).toEqual(['now'])
  })

  it('holds navigation until the rewind pop lands, so the pop cannot undo the new route', () => {
    const h = harness([sheet('goal')], { deferPops: true })
    h.closeSheet('goal')
    expect(h.calls.rewind).toEqual([1])
    const ran = []
    h.navigate(() => ran.push('workout'))
    expect(ran).toEqual([])
    h.landPops()
    expect(ran).toEqual(['workout'])
  })

  it('keeps requests in order and flushes them once', () => {
    const h = harness([sheet('goal')], { deferPops: true })
    h.closeSheet('goal')
    const ran = []
    h.navigate(() => ran.push('a'))
    h.navigate(() => ran.push('b'))
    h.landPops()
    h.pop()
    expect(ran).toEqual(['a', 'b'])
  })

  it('flushes held navigation on dispose rather than dropping it', () => {
    const h = harness([sheet('goal')], { deferPops: true })
    h.closeSheet('goal')
    const ran = []
    h.navigate(() => ran.push('a'))
    h.dispose()
    expect(ran).toEqual(['a'])
  })

  it('flushes after a timeout if the pop never arrives and clears the pending rewind', () => {
    vi.useFakeTimers()
    try {
      const h = harness([sheet('goal')], { deferPops: true })
      h.closeSheet('goal')
      const ran = []
      h.navigate(() => ran.push('a'))
      expect(ran).toEqual([])
      vi.advanceTimersByTime(1000)
      expect(ran).toEqual(['a'])

      h.navigate(() => ran.push('b'))
      expect(ran).toEqual(['a', 'b'])
      expect(h.handle()).toBe(false)
    } finally { vi.useRealTimers() }
  })

  it('pushes a sheet opened while a close rewind is pending after the rewind pop lands, so closing it ends where it started', () => {
    const h = harness([], { deferPops: true })
    h.openSheets([sheet('reading')])
    h.openSheets([])
    h.openSheets([sheet('preview')])
    expect(h.calls.push).toHaveLength(1)
    expect(h.calls.rewind).toEqual([1])

    h.landPops()
    expect(h.calls.push).toHaveLength(2)

    h.openSheets([])
    expect(h.calls.rewind).toEqual([1, 1])
    h.landPops()
    expect(h.handle()).toBe(false)
  })

  it('runs a held push and rewind in order when the new sheet closes before the first rewind lands', () => {
    const h = harness([], { deferPops: true })
    h.openSheets([sheet('reading')])
    h.openSheets([])
    h.openSheets([sheet('preview')])
    h.openSheets([])
    expect(h.calls.push).toHaveLength(1)
    expect(h.calls.rewind).toEqual([1])

    h.landPops()
    expect(h.calls.push).toHaveLength(2)
    expect(h.calls.rewind).toEqual([1, 1])

    h.landPops()
    expect(h.handle()).toBe(false)
  })

  it('pushes a held sheet entry after the rewind wait if its pop never lands', () => {
    vi.useFakeTimers()
    try {
      const h = harness([], { deferPops: true })
      h.openSheets([sheet('reading')])
      h.openSheets([])
      h.openSheets([sheet('preview')])
      expect(h.calls.push).toHaveLength(1)

      vi.advanceTimersByTime(1000)
      expect(h.calls.push).toHaveLength(2)

      h.openSheets([])
      expect(h.calls.rewind).toEqual([1, 1])
    } finally { vi.useRealTimers() }
  })

  it('consumes a Back press while a close rewind is pending, without rewinding again', () => {
    const h = harness([sheet('goal')], { deferPops: true })
    h.closeSheet('goal')
    expect(h.calls.rewind).toEqual([1])
    expect(h.handle()).toBe(true)
    expect(h.calls.rewind).toEqual([1])
    h.landPops()
    expect(h.handle()).toBe(false)
  })

  it('ignores a Back press delivered after dispose', () => {
    const h = harness([sheet('goal')])
    const raw = h.rawHandle()
    h.dispose()
    expect(raw()).toBe(false)
    expect(h.calls.rewind).toEqual([])
    expect(h.calls.close).toEqual([])
  })

  it('runs navigation handed to the gate after dispose instead of holding it forever', () => {
    const h = harness([sheet('goal')], { deferPops: true })
    h.closeSheet('goal')
    const rawGate = h.rawGate()
    h.dispose()
    const ran = []
    rawGate(() => ran.push('late'))
    expect(ran).toEqual(['late'])
  })

  it('flushes held navigation when the rewind wait elapses, timed from the first held request', () => {
    vi.useFakeTimers()
    try {
      const h = harness([sheet('goal')], { deferPops: true })
      h.closeSheet('goal')
      const ran = []
      h.navigate(() => ran.push('a'))
      vi.advanceTimersByTime(499)
      expect(ran).toEqual([])
      h.navigate(() => ran.push('b'))
      vi.advanceTimersByTime(1)
      expect(ran).toEqual(['a', 'b'])
    } finally { vi.useRealTimers() }
  })

  it('keeps navigation held while a rewind is pending even when sheets change meanwhile', () => {
    const h = harness([sheet('goal')], { deferPops: true })
    h.closeSheet('goal')
    const ran = []
    h.navigate(() => ran.push('workout'))
    h.openSheets([sheet('preview')])
    expect(ran).toEqual([])
    h.landPops()
    expect(ran).toEqual(['workout'])
  })

  it('holds navigation across a multi-sheet close rewind until its single pop lands', () => {
    const h = harness([sheet('lower'), sheet('upper')], { deferPops: true })
    h.openSheets([])
    expect(h.calls.rewind).toEqual([2])
    const ran = []
    h.navigate(() => ran.push('workout'))
    expect(ran).toEqual([])
    h.landPops()
    expect(ran).toEqual(['workout'])
  })
})
