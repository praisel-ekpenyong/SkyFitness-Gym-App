import { EXDB, EXIDX, isCardio, isBodyweightEq } from './exercises.js'
import { t } from './i18n.js'

/** @typedef {import('./types.js').CustomExercise} CustomExercise */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {Partial<Omit<Entry, 'sets'> & Omit<Target, 'sets'>>} Named */

/** @type {CustomExercise[]} */
const BUILT_IN = EXDB.map(e => EXIDX[e.id])

/**
 * @typedef {Object} Catalogue
 * @property {(id: unknown) => CustomExercise | undefined} get
 * @property {(id: string) => CustomExercise} getOrUnknown
 * @property {(id: unknown) => boolean} has
 * @property {(entry: string | Named | null | undefined) => string} name
 * @property {(idOrExercise: string | CustomExercise | Partial<Entry> | Target | null | undefined) => boolean} isCardio
 * @property {(idOrExercise: string | CustomExercise | null | undefined) => boolean} isBodyweight
 * @property {() => CustomExercise[]} all
 */

/**
 * @param {string} id
 * @returns {CustomExercise}
 */
const unknownExercise = id =>
  ({ id, name: t('Unknown exercise'), bodyPart: '', tg: '', eq: '', sm: [], st: [], missing: true })

/**
 * @param {Named} own
 * @returns {CustomExercise | undefined}
 */
const embeddedOf = own => (own.exercise && typeof own.exercise === 'object' ? own.exercise : undefined)

/**
 * @param {Named} own
 * @returns {string}
 */
const statedName = own => own.muscleSnapshot?.name || own.name || own.name || own.target?.name || own.target?.name || ''

/**
 * @param {CustomExercise[]} customEx
 * @returns {Catalogue}
 */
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
 * @param {CustomExercise[] | null | undefined} customEx
 * @returns {Catalogue}
 */
export function catalogueOf(customEx) {
  if (!customEx) return NO_CUSTOM
  let c = memo.get(customEx)
  if (!c) memo.set(customEx, c = build(customEx))
  return c
}

/**
 * @param {{ customEx?: CustomExercise[] } | null | undefined} profile
 * @returns {Catalogue}
 */
export const catalogueOfProfile = profile => catalogueOf(Array.isArray(profile?.customEx) ? profile.customEx : null)

/**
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
