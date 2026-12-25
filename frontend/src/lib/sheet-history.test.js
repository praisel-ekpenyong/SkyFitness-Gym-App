import { describe, expect, it } from 'vitest'
import { backRewindsHistory, consumesBack, createSheetHistoryState, isProgrammaticRewindPending, transitionSheetHistory } from './sheet-history.ts'

const sheet = (id, locked = false) => ({ id, locked })

const open = (state, sheets, href = '#/workout') =>
  transitionSheetHistory(state, { type: 'sheets-changed', sheets, href })
const pop = (state, sheets, href = '#/workout') =>
  transitionSheetHistory(state, { type: 'pop', sheets, href })

describe('sheet history transitions', () => {
  it('drains a lower tombstone when the remaining top sheet is popped', () => {
    let result = open(createSheetHistoryState(), [sheet('lower'), sheet('upper')])
    expect(result.state.entries.map(entry => entry.backEligible)).toEqual([true, true])

    result = open(result.state, [sheet('upper')])
    expect(result.state.entries.map(entry => entry.backEligible)).toEqual([false, true])
    expect(result.state.entries).toHaveLength(2)

    result = pop(result.state, [sheet('upper')])
    expect(result.state.entries).toEqual([])
    expect(result.state.pendingProgrammaticPops).toBe(1)
    expect(result.effects).toEqual([{ type: 'close', id: 'upper' }, { type: 'rewind', count: 1 }])
    expect(consumesBack(result.state)).toBe(true)
  })

  it('absorbs the browser pop caused by its own rewind without touching entries again', () => {
    let result = open(createSheetHistoryState(), [sheet('goal')])
    result = open(result.state, [])
    expect(result.state.pendingProgrammaticPops).toBe(1)

    const absorbed = pop(result.state, [])
    expect(absorbed.effects).toEqual([])
    expect(absorbed.state.pendingProgrammaticPops).toBe(0)
    expect(absorbed.state.entries).toEqual(result.state.entries)
    expect(consumesBack(absorbed.state)).toBe(false)
  })

  it('reports an in-flight programmatic rewind until its own pop is absorbed', () => {
    let result = open(createSheetHistoryState(), [sheet('goal')])
    expect(isProgrammaticRewindPending(result.state)).toBe(false)

    result = open(result.state, [])
    expect(isProgrammaticRewindPending(result.state)).toBe(true)

    const absorbed = pop(result.state, [])
    expect(isProgrammaticRewindPending(absorbed.state)).toBe(false)
  })

  it('does not queue a programmatic rewind for a sheet closed after navigation', () => {
    let result = open(createSheetHistoryState(), [sheet('navigating')])
    result = transitionSheetHistory(result.state, { type: 'sheets-changed', sheets: [], href: '#/plan' })
    expect(result.state.entries).toHaveLength(1)
    expect(result.state.entries[0].backEligible).toBe(false)
    expect(result.state.pendingProgrammaticPops).toBe(0)

    result = pop(result.state, [], '#/plan')
    expect(result.state.entries).toEqual([])
    expect(result.state.pendingProgrammaticPops).toBe(0)
  })

  it('clears pending programmatic pops on rewind-timeout without dropping open entries', () => {
    let result = open(createSheetHistoryState(), [sheet('lower'), sheet('upper')])
    result = open(result.state, [sheet('lower')])
    expect(isProgrammaticRewindPending(result.state)).toBe(true)

    const timedOut = transitionSheetHistory(result.state, { type: 'rewind-timeout' })
    expect(isProgrammaticRewindPending(timedOut.state)).toBe(false)
    expect(timedOut.state.entries.map(e => e.sheetId)).toEqual(['lower'])
    expect(consumesBack(timedOut.state)).toBe(true)
    expect(timedOut.effects).toEqual([])

    const noop = transitionSheetHistory(timedOut.state, { type: 'rewind-timeout' })
    expect(noop.state).toEqual(timedOut.state)
    expect(noop.state.pendingProgrammaticPops).toBe(0)
    expect(noop.state.entries.map(e => e.sheetId)).toEqual(['lower'])
    expect(noop.effects).toEqual([])
  })

  it('starts with no sheets, no entries and nothing pending', () => {
    expect(createSheetHistoryState()).toEqual({ sheetIds: [], entries: [], pendingProgrammaticPops: 0 })
  })

  it('pushes one history entry per newly opened sheet and none for a sheet already open', () => {
    let result = open(createSheetHistoryState(), [sheet('a'), sheet('b')])
    expect(result.effects).toEqual([{ type: 'push' }, { type: 'push' }])
    expect(result.state.entries.map(entry => entry.locked)).toEqual([false, false])

    result = open(result.state, [sheet('a'), sheet('b'), sheet('c')])
    expect(result.effects).toEqual([{ type: 'push' }])

    result = open(result.state, [sheet('a'), sheet('b'), sheet('c')])
    expect(result.effects).toEqual([])
  })

  it('stores a locked sheet flag as a boolean on its entry', () => {
    const result = transitionSheetHistory(createSheetHistoryState(), {
      type: 'sheets-changed',
      sheets: [{ id: 'a', locked: 1 }],
      href: '#/workout',
    })
    expect(result.state.entries[0].locked).toBe(true)
  })

  it('queues a rewind of itself when a sheet closed on the same href is drained', () => {
    let result = open(createSheetHistoryState(), [sheet('goal')])
    result = open(result.state, [])
    expect(result.effects).toEqual([{ type: 'rewind', count: 1 }])
    expect(result.state.entries).toEqual([])
    expect(result.state.pendingProgrammaticPops).toBe(1)
  })

  it('closes the top sheet when its entry is popped and no tombstone remains below', () => {
    let result = open(createSheetHistoryState(), [sheet('a'), sheet('b')])
    result = pop(result.state, [sheet('a'), sheet('b')])
    expect(result.effects).toEqual([{ type: 'close', id: 'b' }])
    expect(result.state.entries.map(entry => entry.sheetId)).toEqual(['a'])
    expect(result.state.pendingProgrammaticPops).toBe(0)
  })

  it('does not close a different sheet than the entry that was popped', () => {
    let result = open(createSheetHistoryState(), [sheet('a'), sheet('b')])
    result = pop(result.state, [sheet('a')])
    expect(result.effects).toEqual([])
    expect(result.state.entries.map(entry => entry.sheetId)).toEqual(['a'])
  })

  it('does not close a tombstone entry whose sheet is still on top', () => {
    let result = open(createSheetHistoryState(), [sheet('a')])
    result = transitionSheetHistory(result.state, { type: 'sheets-changed', sheets: [], href: '#/plan' })
    result = pop(result.state, [sheet('a')], '#/plan')
    expect(result.effects).toEqual([])
    expect(result.state.entries).toEqual([])
    expect(result.state.pendingProgrammaticPops).toBe(0)
  })

  it('does not close anything when no sheet remains after the pop', () => {
    let result = open(createSheetHistoryState(), [sheet('a')])
    result = pop(result.state, [])
    expect(result.effects).toEqual([])
    expect(result.state.entries).toEqual([])
  })

  it('re-pushes history and keeps the state when the popped top sheet is locked', () => {
    const opened = open(createSheetHistoryState(), [sheet('a', true)])
    const result = pop(opened.state, [sheet('a', true)])
    expect(result.state).toEqual(opened.state)
    expect(result.effects).toEqual([{ type: 'push' }])
  })

  it('also reports the pop when the locked top sheet asks to be told', () => {
    const asking = [{ ...sheet('a', true), asks: true }]
    const opened = open(createSheetHistoryState(), asking)
    const result = pop(opened.state, asking)
    expect(result.state).toEqual(opened.state)
    expect(result.effects).toEqual([{ type: 'push' }, { type: 'ask', id: 'a' }])
  })

  it('treats a pop with no entries as a no-op', () => {
    const state = createSheetHistoryState()
    const result = pop(state, [sheet('a')])
    expect(result.state).toEqual(state)
    expect(result.effects).toEqual([])
  })

  it('refuses an unknown action', () => {
    expect(() => transitionSheetHistory(createSheetHistoryState(), { type: 'bogus' }))
      .toThrow('Unknown sheet history action')
  })
})

describe('backRewindsHistory', () => {
  it('rewinds only for an unlocked top entry with no rewind already pending', () => {
    expect(backRewindsHistory(createSheetHistoryState())).toBe(false)

    const unlocked = open(createSheetHistoryState(), [sheet('a')])
    expect(backRewindsHistory(unlocked.state)).toBe(true)

    const locked = open(createSheetHistoryState(), [sheet('a', true)])
    expect(backRewindsHistory(locked.state)).toBe(false)

    let pending = open(createSheetHistoryState(), [sheet('lower'), sheet('upper')])
    pending = open(pending.state, [sheet('lower')])
    expect(isProgrammaticRewindPending(pending.state)).toBe(true)
    expect(backRewindsHistory(pending.state)).toBe(false)
  })
})
