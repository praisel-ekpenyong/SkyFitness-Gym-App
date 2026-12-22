import { EXDB, EXIDX, isCardio, isBodyweightEq } from './exercises.ts'
import { t } from './i18n.ts'

import type { CustomExercise, Entry, Target } from './types.ts'

type Named = Partial<Omit<Entry, 'sets'> & Omit<Target, 'sets'>>

const BUILT_IN: CustomExercise[] = EXDB.map(e => EXIDX[e.id])

export interface Catalogue {
  get: (id: unknown) => CustomExercise | undefined
  getOrUnknown: (id: string) => CustomExercise
  has: (id: unknown) => boolean
  name: (entry: string | Named | null | undefined) => string
  isCardio: (idOrExercise: string | CustomExercise | Partial<Entry> | Target | null | undefined) => boolean
  isBodyweight: (idOrExercise: string | CustomExercise | null | undefined) => boolean
  all: () => CustomExercise[]
}

const unknownExercise = (id: string): CustomExercise =>
  ({ id, name: t('Unknown exercise'), bodyPart: '', tg: '', eq: '', sm: [], st: [], missing: true })

const embeddedOf = (own: Named): CustomExercise | undefined => (own.exercise && typeof own.exercise === 'object' ? own.exercise : undefined)

const statedName = (own: Named): string => own.muscleSnapshot?.name || own.name || own.target?.name || ''

function build(customEx: CustomExercise[]): Catalogue {
  const index: Map<string, CustomExercise> = new Map(BUILT_IN.map(e => [e.id, e]))
  customEx.forEach(e => index.set(e.id, e))

  const get: Catalogue['get'] = id => (typeof id === 'string' ? index.get(id) : undefined)
  const has: Catalogue['has'] = id => get(id) !== undefined

  const name: Catalogue['name'] = entry => {
    if (typeof entry === 'string' || entry == null) return get(entry)?.name ?? t('Unknown exercise')
    const live = (get(entry.id) || embeddedOf(entry))?.name
    return statedName(entry) || live || (typeof entry.id === 'string' ? entry.id : '')
  }

  return {
    get,
    getOrUnknown: id => get(id) ?? unknownExercise(id),
    has,
    name,
    isCardio: idOrEx => isCardio(typeof idOrEx === 'string' ? get(idOrEx) : idOrEx),
    isBodyweight: idOrEx => isBodyweightEq(typeof idOrEx === 'string' ? get(idOrEx) : idOrEx),
    all: () => [...customEx, ...BUILT_IN.map(e => index.get(e.id) ?? e)],
  }
}

const NO_CUSTOM = build([])
const memo: WeakMap<CustomExercise[], Catalogue> = new WeakMap()

export function catalogueOf(customEx: CustomExercise[] | null | undefined): Catalogue {
  if (!customEx) return NO_CUSTOM
  let c = memo.get(customEx)
  if (!c) memo.set(customEx, c = build(customEx))
  return c
}

export const catalogueOfProfile = (profile: { customEx?: CustomExercise[] } | null | undefined): Catalogue => catalogueOf(Array.isArray(profile?.customEx) ? profile.customEx : null)

export const exerciseFor = (entry: Entry | Partial<Entry> | CustomExercise | Target | null | undefined, catalogue: Catalogue): CustomExercise | Partial<Entry> | Target | null => {
  const source = entry && typeof entry === 'object' ? entry : null
  if (!source) return null
  const embedded = 'exercise' in source ? source.exercise : undefined
  return catalogue.get(source.id) || (embedded && typeof embedded === 'object' ? embedded : source)
}
