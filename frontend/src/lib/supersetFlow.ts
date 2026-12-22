import { hasWork, isEntryIndex } from './session-progress.ts'
import { doneWorkSets } from './set-row.ts'

import type { Entry, Target } from './types.ts'

export function setProgressHighWater(entry: Entry, previous: number = 0): { isNew: boolean; highWater: number } {
  const done = doneWorkSets(entry).length
  return { isNew: done > previous, highWater: Math.max(previous, done) }
}

export function supersetFlowStep(entries: Entry[], group: number[], fromIdx: number): { groupDone: boolean; roundDone: boolean; nextIdx: number | null } | null {
  if (!Array.isArray(entries) || !Array.isArray(group) || group.length <= 1) return null
  const pos = group.indexOf(fromIdx)
  if (pos < 0) return null

  const groupDone = !group.some(idx => hasWork(entries, idx))
  if (groupDone) return { groupDone: true, roundDone: false, nextIdx: null }

  const wrapped = [...group.slice(pos + 1), ...group.slice(0, pos + 1)]
  const nextIdx = wrapped.find(idx => hasWork(entries, idx)) ?? null
  const roundDone = !group.slice(pos + 1).some(idx => hasWork(entries, idx))
  return { groupDone: false, roundDone, nextIdx }
}

export function cleanupSg(ex: Array<Entry | Target> | null | undefined) {
  if (!Array.isArray(ex)) return
  ex.forEach((e, i) => {
    if (e.group && !(ex[i - 1]?.group === e.group || ex[i + 1]?.group === e.group)) delete e.group
  })
}

function contiguousSgGroup(items: Array<Entry | Target>, idx: number): number[] {
  const sg = items[idx]?.group
  if (!sg) return [idx]
  let first = idx
  let last = idx
  while (first > 0 && items[first - 1]?.group === sg) first--
  while (last + 1 < items.length && items[last + 1]?.group === sg) last++
  return Array.from({ length: last - first + 1 }, (_, i) => first + i)
}

function freshSg(items: Array<Entry | Target>, first: number, second: number): string {
  const base = `sg-${Math.min(first, second)}-${Math.max(first, second)}`
  let sg = base
  let n = 2
  while (items.some(e => e.group === sg)) sg = `${base}-${n++}`
  return sg
}

export const canPair = (items: Array<Entry | Target> | null | undefined, first: unknown, second: unknown): boolean =>
  isEntryIndex(items, first) && isEntryIndex(items, second) && typeof first === 'number' && typeof second === 'number' && Math.abs(first - second) === 1

const canUnpair = (items: Array<Entry | Target> | null | undefined, idx: unknown): boolean => isEntryIndex(items, idx)

export function pairAdjacent<T extends Entry | Target>(items: T[], first: number, second: number, groupId?: string): T[] {
  if (!Array.isArray(items)) throw new TypeError('Superset entries must be an array')
  if (!canPair(items, first, second)) throw new RangeError('Superset entries must be two adjacent Entries')

  const next = items.map(e => ({ ...e }))
  const left = Math.min(first, second)
  const right = Math.max(first, second)
  const group = groupId || next[left].group || next[right].group || freshSg(next, left, right)
  const members = new Set([...contiguousSgGroup(next, left), ...contiguousSgGroup(next, right)])
  members.forEach(i => { next[i].group = group })
  return next
}

export function unpairSuperset<T extends Entry | Target>(items: T[], idx: number): T[] {
  if (!Array.isArray(items)) throw new TypeError('Superset entries must be an array')
  if (!canUnpair(items, idx)) throw new RangeError('Superset entry index is invalid')
  const next = items.map(e => ({ ...e }))
  delete next[idx].group
  next.forEach((e, i) => {
    if (e.group && !(next[i - 1]?.group === e.group || next[i + 1]?.group === e.group)) delete e.group
  })
  return next
}

export function supersetGroups(items: Array<Entry | Target> | null | undefined): number[][] {
  if (!Array.isArray(items)) return []
  const groups: number[][] = []
  items.forEach((e, i) => {
    const prev = items[i - 1]
    if (i > 0 && e.group && prev && prev.group && e.group === prev.group) groups[groups.length - 1].push(i)
    else groups.push([i])
  })
  return groups
}
