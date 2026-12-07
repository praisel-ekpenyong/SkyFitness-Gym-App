import { EXDB, EXIDX, isCardio, isBodyweightEq } from './exercises.js'
import { t } from './i18n.js'

/** @typedef {import('./types.js').CustomExercise} CustomExercise */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {Partial<Omit<Entry, 'sets'> & Omit<Target, 'sets'>>} Named - An Entry or Routine target read for its name. */

/** The built-in exercises in catalogue order. @type {CustomExercise[]} */
const BUILT_IN = EXDB.map(e => EXIDX[e.id])

/**
 * @typedef {Object} Catalogue
 * @property {(id: unknown) => CustomExercise | undefined} get - The exercise with this id; a custom one shadows a built-in of the same id.
 * @property {(id: string) => CustomExercise} getOrUnknown - `get(id)`, else an Unknown exercise carrying this id (`missing: true`).
 * @property {(id: unknown) => boolean} has - True when `get(id)` finds an exercise.
 * @property {(entry: string | Named | null | undefined) => string} name - Display name. A bare id (or nothing) that is missing reads "Unknown exercise"; an object that is missing reads its own id.
 * @property {(idOrExercise: string | CustomExercise | Partial<Entry> | Target | null | undefined) => boolean} isCardio
 * @property {(idOrExercise: string | CustomExercise | null | undefined) => boolean} isBodyweight
 * @property {() => CustomExercise[]} all - Custom exercises first, then the built-in ones.
 */

/**
 * The Unknown exercise a screen shows for an id the catalogue cannot find.
 * @param {string} id
 * @returns {CustomExercise}
 */
const unknownExercise = id =>
  ({ id, name: t('Unknown exercise'), bodyPart: '', tg: '', eq: '', sm: [], st: [], missing: true })

/** @param {Named} own @returns {CustomExercise | undefined} */
const embeddedOf = own => (own.exercise && typeof own.exercise === 'object' ? own.exercise : undefined)

/** The name an entry or routine target carries itself: frozen, then its own, then its target's. @param {Named} own @returns {string} */
const statedName = own => own.muscleSnapshot?.name || own.name || own.name || own.target?.name || own.target?.name || ''

/** @param {CustomExercise[]} customEx @returns {Catalogue} */
function build(customEx) {
  /** @type {Map<string, CustomExercise>} */
  const index = new Map(BUILT_IN.map(e => [e.id, e]))
  customEx.forEach(e => index.set(e.id, e))

  /** @type {Catalogue['get']} */
  const get = id => (typeof id === 'string' ? index.get(id) : undefined)
  /** @type {Catalogue['has']} */
  const has = id => get(id) !== undefined

  /** @type {Catalogue['name']} */
  const name = entry => {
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
/** @type {WeakMap<CustomExercise[], Catalogue>} */
const memo = new WeakMap()

/**
 * The exercises Sky knows for one set of custom exercises. Memoized on the `customEx` reference, so
 * it is cheap to call on every render.
 * @param {CustomExercise[] | null | undefined} customEx - The profile's custom exercises; nullish means none.
 * @returns {Catalogue}
 */
export function catalogueOf(customEx) {
  if (!customEx) return NO_CUSTOM
  let c = memo.get(customEx)
  if (!c) memo.set(customEx, c = build(customEx))
  return c
}

/**
 * The exercises Sky knows for a Profile. The one way for app code to read the Catalogue, so callers
 * never name where it comes from.
 * @param {{ customEx?: CustomExercise[] } | null | undefined} profile - A Profile; nullish, or one without a custom list, means none.
 * @returns {Catalogue}
 */
export const catalogueOfProfile = profile => catalogueOf(Array.isArray(profile?.customEx) ? profile.customEx : null)

/**
 * The exercise an Entry (or exercise-like object) stands for: the catalogue's, else the Entry's
 * embedded exercise, else the Entry itself.
 * @param {Entry | Partial<Entry> | CustomExercise | Target | null | undefined} entry
 * @param {Catalogue} catalogue
 * @returns {CustomExercise | Partial<Entry> | Target | null}
 */
export const exerciseFor = (entry, catalogue) => {
  const source = entry && typeof entry === 'object' ? entry : null
  if (!source) return null
  const embedded = 'exercise' in source ? source.exercise : undefined
  return catalogue.get(source.id) || (embedded && typeof embedded === 'object' ? embedded : source)
}
