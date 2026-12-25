import { assignWeekday } from './schedule.ts'
import { actRoutine } from './routines.ts'
import { ownCopy } from './plans/own-copy.ts'
import type { Profile, Routine } from './types.ts'

const SPEC: [string, string, [string, number, number][]][] = [
  ['Push Day', 'barbell', [['0025', 4, 8], ['0047', 3, 10], ['0426', 3, 10], ['0334', 3, 12], ['0241', 3, 12], ['0251', 3, 10]]],
  ['Pull Day', 'pullup', [['2330', 4, 10], ['0027', 4, 8], ['1323', 3, 10], ['0031', 3, 10], ['0313', 3, 12]]],
  ['Leg Day', 'legs', [['0043', 4, 8], ['0085', 3, 10], ['0739', 3, 12], ['0585', 3, 12], ['0586', 3, 12], ['0605', 4, 15]]]
]

const starterRoutines = (): Partial<Routine>[] =>
  SPEC.map(([name, icon, list]) => ({ name, icon, ex: list.map(([id, sets, reps]) => ({ id, sets, reps, weight: 0 })) }))

const ownStarterCopy = (S: Profile, [name, , list]: typeof SPEC[number]) => ownCopy(S, name, list.map(([id]) => id))

export const starterPlanMissing = (S: Profile): number => SPEC.filter(spec => !ownStarterCopy(S, spec)).length

export function applyStarterPlan(S: Profile): [string, string, string] {
  S.routines ??= []
  const [push, pull, legs] = starterRoutines().map((routine, i) => ownStarterCopy(S, SPEC[i])?.id ?? actRoutine(S, { type: 'import', routine }).result?.id ?? '')
  assignWeekday(S, 1, push)
  assignWeekday(S, 3, pull)
  assignWeekday(S, 5, legs)
  return [push, pull, legs]
}
