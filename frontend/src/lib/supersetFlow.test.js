import { describe, expect, it } from 'vitest'
import { pairAdjacent, unpairSuperset, supersetGroups, setProgressHighWater, supersetFlowStep, cleanupSg, canPair } from './supersetFlow.ts'

describe('pairAdjacent / unpairSuperset', () => {
  it('pairs adjacent entries under one sg-{i}-{j} id without mutating the source', () => {
    const entries = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    const paired = pairAdjacent(entries, 1, 2)

    expect(paired[1].group).toBe('sg-1-2')
    expect(paired[2].group).toBe('sg-1-2')
    expect(paired[0].group).toBeUndefined()
    expect(entries).toEqual([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
    expect(supersetGroups(paired)).toEqual([[0], [1, 2]])
  })

  it('reuses the existing group id when one member is already paired', () => {
    const entries = [{ id: 'a', group: 'sg-0-1' }, { id: 'b', group: 'sg-0-1' }, { id: 'c' }]
    const paired = pairAdjacent(entries, 1, 2)

    expect(paired.map(e => e.group)).toEqual(['sg-0-1', 'sg-0-1', 'sg-0-1'])
  })

  it('unpairs one entry and prunes partners left without an adjacent mate', () => {
    const entries = [
      { id: 'a', group: 'sg-0-2' }, { id: 'b', group: 'sg-0-2' }, { id: 'c', group: 'sg-0-2' }
    ]
    const unpaired = unpairSuperset(entries, 1)

    expect(unpaired.every(e => e.group === undefined)).toBe(true)
    expect(entries.map(e => e.group)).toEqual(['sg-0-2', 'sg-0-2', 'sg-0-2'])
  })

  it('rejects a non-adjacent pairing request', () => {
    const entries = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

    expect(() => pairAdjacent(entries, 0, 2)).toThrow(/adjacent/)
    expect(entries).toEqual([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
  })
})

describe('setProgressHighWater', () => {
  const entry = {
    sets: [
      { weight: 60, r: 8, done: true, phase: 'work' },
      { weight: 60, r: 8, done: true, phase: 'work' },
      { weight: 30, r: 8, done: true, phase: 'warmup' },
      { weight: 60, r: 8, done: false, phase: 'work' },
    ],
  }

  it('counts finished work sets against the previous high water', () => {
    expect(setProgressHighWater(entry, 1)).toEqual({ isNew: true, highWater: 2 })
    expect(setProgressHighWater(entry, 2)).toEqual({ isNew: false, highWater: 2 })
    expect(setProgressHighWater(entry, 5)).toEqual({ isNew: false, highWater: 5 })
  })

  it('defaults the previous high water to zero', () => {
    expect(setProgressHighWater(entry)).toEqual({ isNew: true, highWater: 2 })
    expect(setProgressHighWater({ sets: [] })).toEqual({ isNew: false, highWater: 0 })
  })
})

describe('supersetFlowStep', () => {
  const remaining = { sets: [{ weight: 10, r: 5, done: false }] }
  const finished = { sets: [{ weight: 10, r: 5, done: true }] }

  it('moves to the next exercise in the group that still has work', () => {
    const entries = [remaining, remaining, remaining]
    expect(supersetFlowStep(entries, [0, 1, 2], 0)).toEqual({ groupDone: false, roundDone: false, nextIdx: 1 })
    expect(supersetFlowStep([finished, remaining, remaining], [0, 1, 2], 0))
      .toEqual({ groupDone: false, roundDone: false, nextIdx: 1 })
  })

  it('ends the round when only the current exercise still has work', () => {
    expect(supersetFlowStep([finished, remaining, finished], [0, 1, 2], 1))
      .toEqual({ groupDone: false, roundDone: true, nextIdx: 1 })
  })

  it('wraps to the first exercise with work and ends the round at the group end', () => {
    expect(supersetFlowStep([remaining, finished, finished], [0, 1, 2], 2))
      .toEqual({ groupDone: false, roundDone: true, nextIdx: 0 })
  })

  it('searches from the next exercise onwards before wrapping, not from the group start', () => {
    expect(supersetFlowStep([remaining, finished, remaining], [0, 1, 2], 1))
      .toEqual({ groupDone: false, roundDone: false, nextIdx: 2 })
  })

  it('reports the group done when nothing in it has work left, warm-ups aside', () => {
    const warmupOnly = { sets: [{ weight: 10, r: 5, done: false, phase: 'warmup' }] }
    expect(supersetFlowStep([finished, finished], [0, 1], 0))
      .toEqual({ groupDone: true, roundDone: false, nextIdx: null })
    expect(supersetFlowStep([warmupOnly, finished], [0, 1], 1))
      .toEqual({ groupDone: true, roundDone: false, nextIdx: null })
  })

  it('refuses a missing list, a group of one, or an exercise outside the group', () => {
    const entries = [remaining, remaining]
    expect(supersetFlowStep(null, [0, 1], 0)).toBeNull()
    expect(supersetFlowStep(entries, null, 0)).toBeNull()
    expect(supersetFlowStep(entries, [0], 0)).toBeNull()
    expect(supersetFlowStep(entries, [0, 1], 5)).toBeNull()
  })
})

describe('cleanupSg and canPair', () => {
  it('deletes a group tag left without an adjacent mate and keeps pairs', () => {
    const entries = [{ id: 'a', group: 'g' }, { id: 'b', group: 'g' }, { id: 'c', group: 'lonely' }]
    cleanupSg(entries)
    expect(entries.map(e => e.group)).toEqual(['g', 'g', undefined])

    const split = [{ id: 'a', group: 'g' }, { id: 'b' }, { id: 'c', group: 'g' }]
    cleanupSg(split)
    expect(split.map(e => e.group)).toEqual([undefined, undefined, undefined])
  })

  it('leaves a missing list alone', () => {
    expect(() => cleanupSg(null)).not.toThrow()
    expect(() => cleanupSg(undefined)).not.toThrow()
  })

  it('pairs only two distinct neighbouring entries', () => {
    const entries = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    expect(canPair(entries, 0, 1)).toBe(true)
    expect(canPair(entries, 2, 1)).toBe(true)
    expect(canPair(entries, 0, 2)).toBe(false)
    expect(canPair(entries, 0, 0)).toBe(false)
    expect(canPair(entries, 0, 3)).toBe(false)
    expect(canPair(entries, 2, 3)).toBe(false)
    expect(canPair(entries, -1, 0)).toBe(false)
    expect(canPair(entries, 0, '1')).toBe(false)
    expect(canPair(entries, 0.5, 1)).toBe(false)
    expect(canPair(null, 0, 1)).toBe(false)
  })
})

describe('pairAdjacent group choice', () => {
  it('gives the same fresh group when the pair is named in reverse', () => {
    const entries = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    const paired = pairAdjacent(entries, 2, 1)
    expect(paired.map(e => e.group)).toEqual([undefined, 'sg-1-2', 'sg-1-2'])
  })

  it('lets an explicit group id win over an existing one', () => {
    const entries = [{ id: 'a', group: 'old' }, { id: 'b', group: 'old' }, { id: 'c' }]
    const paired = pairAdjacent(entries, 0, 1, 'mine')
    expect(paired.map(e => e.group)).toEqual(['mine', 'mine', undefined])
  })

  it('reuses the right member\'s group and its contiguous mates when the left has none', () => {
    const entries = [{ id: 'a' }, { id: 'b', group: 'gr' }, { id: 'c', group: 'gr' }]
    const paired = pairAdjacent(entries, 0, 1)
    expect(paired.map(e => e.group)).toEqual(['gr', 'gr', 'gr'])
  })

  it('merges two existing groups under the left member\'s group', () => {
    const entries = [
      { id: 'a', group: 'gl' }, { id: 'b', group: 'gl' },
      { id: 'c', group: 'gr' }, { id: 'd', group: 'gr' },
    ]
    const paired = pairAdjacent(entries, 1, 2)
    expect(paired.map(e => e.group)).toEqual(['gl', 'gl', 'gl', 'gl'])
  })

  it('rewrites every contiguous mate to an explicit group id, on both sides', () => {
    const entries = [
      { id: 'a', group: 'gl' }, { id: 'b', group: 'gl' },
      { id: 'c', group: 'gr' }, { id: 'd', group: 'gr' },
    ]
    const paired = pairAdjacent(entries, 1, 2, 'mine')
    expect(paired.map(e => e.group)).toEqual(['mine', 'mine', 'mine', 'mine'])
  })

  it('rewrites the left member\'s mates when the right member brings no group', () => {
    const entries = [{ id: 'a', group: 'gl' }, { id: 'b', group: 'gl' }, { id: 'c' }]
    const paired = pairAdjacent(entries, 1, 2, 'mine')
    expect(paired.map(e => e.group)).toEqual(['mine', 'mine', 'mine'])
  })

  it('does not rewrite an entry before the left member\'s mates', () => {
    const entries = [{ id: 'a' }, { id: 'b', group: 'gl' }, { id: 'c', group: 'gr' }]
    const paired = pairAdjacent(entries, 1, 2, 'mine')
    expect(paired.map(e => e.group)).toEqual([undefined, 'mine', 'mine'])
  })

  it('steps past a fresh group id that an unrelated pair already carries', () => {
    const entries = [
      { id: 'a' }, { id: 'b' },
      { id: 'c', group: 'sg-0-1' }, { id: 'd', group: 'sg-0-1' },
    ]
    const paired = pairAdjacent(entries, 0, 1)
    expect(paired.map(e => e.group)).toEqual(['sg-0-1-2', 'sg-0-1-2', 'sg-0-1', 'sg-0-1'])
  })

  it('rejects a non-number or out-of-range index', () => {
    const entries = [{ id: 'a' }, { id: 'b' }]
    expect(() => pairAdjacent(entries, 0, '1')).toThrow(RangeError)
    expect(() => pairAdjacent(entries, 0, 3)).toThrow(RangeError)
  })
})

describe('unpairSuperset edges', () => {
  it('prunes the partner left alone when the first of a pair is unpaired', () => {
    const entries = [{ id: 'a', group: 'g' }, { id: 'b', group: 'g' }]
    expect(unpairSuperset(entries, 0).map(e => e.group)).toEqual([undefined, undefined])
  })

  it('leaves the far pair standing when the middle of four is unpaired', () => {
    const entries = [
      { id: 'a', group: 'g' }, { id: 'b', group: 'g' },
      { id: 'c', group: 'g' }, { id: 'd', group: 'g' },
    ]
    expect(unpairSuperset(entries, 1).map(e => e.group)).toEqual([undefined, undefined, 'g', 'g'])
  })

  it('does not break a neighbouring pair when an ungrouped entry is unpaired', () => {
    const entries = [{ id: 'a', group: 'g' }, { id: 'b', group: 'g' }, { id: 'c' }]
    expect(unpairSuperset(entries, 2).map(e => e.group)).toEqual(['g', 'g', undefined])
    expect(unpairSuperset([{ id: 'a' }], 0)).toEqual([{ id: 'a' }])
  })

  it('rejects a negative index', () => {
    expect(() => unpairSuperset([{ id: 'a' }], -1)).toThrow(RangeError)
  })
})

describe('supersetGroups', () => {
  it('groups only immediately neighbouring entries sharing a group', () => {
    expect(supersetGroups([])).toEqual([])
    expect(supersetGroups([{ id: 'a' }])).toEqual([[0]])
    expect(supersetGroups([{ group: 'g' }, { group: 'g' }, { group: 'g' }])).toEqual([[0, 1, 2]])
    expect(supersetGroups([{ group: 'g' }, { group: 'g' }, { group: 'h' }, { group: 'h' }]))
      .toEqual([[0, 1], [2, 3]])
    expect(supersetGroups([{ group: 'g' }, { id: 'b' }, { group: 'g' }])).toEqual([[0], [1], [2]])
  })
})

describe('guards for direct callers', () => {
  it('refuses entries that are not an array, and an index that is not an Entry', () => {
    expect(() => pairAdjacent('x', 0, 1)).toThrow('Superset entries must be an array')
    expect(() => unpairSuperset('x', 0)).toThrow('Superset entries must be an array')
    expect(() => unpairSuperset([{ id: 'a' }], 3)).toThrow('Superset entry index is invalid')
    expect(supersetGroups(null)).toEqual([])
  })
})
