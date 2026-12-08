
import { smOf } from './exercises.js'
import { muscleName, canonicalMuscle, primaryMuscleOf, secondaryMusclesOf } from './muscles.js'

/**
 * @typedef {{
 *   primary: string | null,
 *   secondaries: string[],
 *   primaryName: string,
 *   rawSm: string[],
 * }} ExerciseSearchContext
 */

/** @typedef {import('./types.js').CustomExercise & { notes?: string }} SearchableExercise */

const SEARCH_STOP_WORDS = new Set(['with', 'on', 'in', 'for', 'the', 'to', 'at', 'and', 'or', 'a', 'an'])

/**
 * @param {string | null | undefined} query
 * @returns {string[]}
 */
export function tokenizeSearchQuery(query) {
  const normalized = String(query || '')
    .replace(/[^\w\s]/g, ' ')
    .toLowerCase()
    .trim()
  if (!normalized) return []
  const rawTokens = normalized.split(/\s+/).filter(Boolean)
  const filtered = rawTokens.filter(t => !SEARCH_STOP_WORDS.has(t) && (t.length > 1 || /\d/.test(t)))
  return filtered.length > 0 ? filtered : rawTokens
}

/**
 * @param {unknown} str
 * @param {string | null | undefined} token
 * @returns {boolean}
 */
export function stringIncludesToken(str, token) {
  if (!str || !token) return false
  const s = String(str).toLowerCase()
  const t = String(token).toLowerCase()
  if (/^\d+$/.test(t)) {
    return new RegExp(`(?<!\\d)${t}(?!\\d)`).test(s)
  }
  return s.includes(t)
}

/**
 * @param {SearchableExercise | null | undefined} ex
 * @returns {ExerciseSearchContext | null}
 */
export function exerciseContext(ex) {
  if (!ex || typeof ex !== 'object') return null
  const primary = primaryMuscleOf(ex)
  const secondaries = secondaryMusclesOf(ex)
  const primaryName = (primary && muscleName(primary)) || ''
  const rawSm = smOf(ex)
  return { primary, secondaries, primaryName, rawSm }
}

/**
 * Checks whether a single token matches an exercise across any of its attributes.
 *
 * @param {string} token - Query token to match.
 * @param {SearchableExercise} ex - Exercise object.
 * @param {ExerciseSearchContext | null} [ctx] - Precomputed exerciseContext(ex) to eliminate repeated derivations.
 * @returns {boolean}
 */
export function tokenMatchesExercise(token, ex, ctx) {
  const context = ctx || exerciseContext(ex)
  if (!context) return false
  const { primary: p, secondaries: s, primaryName: pName, rawSm: sm } = context
  const tokenSlug = canonicalMuscle(token)
  if (tokenSlug) {
    if (p === tokenSlug) return true
    if (s && s.includes(tokenSlug)) return true
  }
  if (stringIncludesToken(ex.name, token)) return true
  if (stringIncludesToken(ex.tg, token)) return true
  if (p && stringIncludesToken(p, token)) return true
  if (pName && stringIncludesToken(pName, token)) return true
  if (s && s.some(m => stringIncludesToken(m, token) || stringIncludesToken(muscleName(m), token))) return true
  if (sm && sm.some(raw => stringIncludesToken(raw, token))) return true
  if (stringIncludesToken(ex.eq, token)) return true
  if (stringIncludesToken(ex.bodyPart, token)) return true
  if (stringIncludesToken(ex.desc || ex.notes, token)) return true
  return false
}

/**
 * @param {SearchableExercise | null | undefined} ex
 * @param {string} query
 * @returns {string | null}
 */
export function secondaryMatchForQuery(ex, query) {
  const tokens = tokenizeSearchQuery(query)
  if (!ex) return null
  const ctx = exerciseContext(ex)
  if (!ctx) return null
  const { primary, primaryName, secondaries, rawSm } = ctx
  const titleLower = String(ex.name || '').toLowerCase()
  const tgLower = String(ex.tg || '').toLowerCase()
  const primaryLower = String(primary || '').toLowerCase()
  const primaryNameLower = String(primaryName || '').toLowerCase()

  for (const token of tokens) {
    const matchesTitle = stringIncludesToken(titleLower, token)
    const tokenSlug = canonicalMuscle(token)
    const matchesPrimary = (tokenSlug && tokenSlug === primary) ||
      stringIncludesToken(tgLower, token) ||
      stringIncludesToken(primaryLower, token) ||
      stringIncludesToken(primaryNameLower, token)

    if (matchesTitle || matchesPrimary) {
      continue
    }

    if (tokenSlug && secondaries.includes(tokenSlug)) {
      return tokenSlug
    }
    const matchedSlug = secondaries.find(m =>
      stringIncludesToken(m, token) || stringIncludesToken(muscleName(m), token)
    )
    if (matchedSlug) return matchedSlug

    const matchedRaw = rawSm.find(s => stringIncludesToken(s, token))
    if (matchedRaw) {
      const slug = canonicalMuscle(matchedRaw)
      if (slug && slug !== primary) return slug
    }
  }

  return null
}

/**
 * @param {SearchableExercise | null | undefined} ex
 * @param {string} query
 * @returns {boolean}
 */
export function matchesExerciseSearch(ex, query) {
  const tokens = tokenizeSearchQuery(query)
  if (tokens.length === 0) return true
  if (!ex) return false
  const ctx = exerciseContext(ex)
  return tokens.some(token => tokenMatchesExercise(token, ex, ctx))
}
