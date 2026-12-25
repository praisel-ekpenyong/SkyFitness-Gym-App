import { smOf } from './exercises.ts'
import { muscleName, canonicalMuscle, primaryMuscleOf, secondaryMusclesOf } from './muscles.ts'
import type { CustomExercise } from './types.ts'

interface ExerciseSearchContext {
  primary: string | null
  secondaries: string[]
  primaryName: string
  rawSm: string[]
}

type SearchableExercise = CustomExercise & { notes?: string }

const SEARCH_STOP_WORDS = new Set(['with', 'on', 'in', 'for', 'the', 'to', 'at', 'and', 'or', 'a', 'an'])

const GYM_WORDS = new Map([
  ['rdl', 'romanian deadlift'], ['rdls', 'romanian deadlift'], ['ohp', 'overhead press'],
  ['bb', 'barbell'], ['db', 'dumbbell'], ['kb', 'kettlebell'],
  ['running', 'run'], ['jog', 'run'], ['jogging', 'run'], ['rowing', 'row'], ['cycling', 'bike'], ['biking', 'bike'],
])
const WHOLE_WORDS = new Map([
  ['run', /\b(runs?|running|jog|jogging)\b/], ['row', /\brow(s|ing)?\b/], ['bike', /\b(bikes?|biking|cycling)\b/],
])
const JOINED_WORD = 6

const singular = (word: string) => (word.length > 2 && /[^s\d]s$/.test(word) && !canonicalMuscle(word) ? word.slice(0, -1) : word)

export const squeezed = (text: string) => text.toLowerCase().replace(/[^a-z\d]/g, '')

export const searchPhrase = (query: string) => tokenizeSearchQuery(query).map(singular).join('')

export function nameIncludesToken(name: string | undefined, token: string): boolean {
  if (stringIncludesToken(name, token) || stringIncludesToken(name, singular(token))) return true
  return token.length >= JOINED_WORD && squeezed(name || '').includes(singular(token))
}

export function tokenizeSearchQuery(query: string | null | undefined): string[] {
  const normalized = String(query || '')
    .replace(/[^\w\s]/g, ' ')
    .toLowerCase()
    .replace(/\w+/g, word => GYM_WORDS.get(word) ?? word)
  const rawTokens = normalized.split(/\s+/).filter(Boolean)
  const filtered = rawTokens.filter(t => !SEARCH_STOP_WORDS.has(t) && (t.length > 1 || /\d/.test(t)))
  return filtered.length > 0 ? filtered : rawTokens
}

function stringIncludesToken(str: unknown, token: string | null | undefined): boolean {
  if (!str || !token) return false
  const s = String(str).toLowerCase()
  const t = String(token).toLowerCase()
  const whole = WHOLE_WORDS.get(t)
  if (whole) return whole.test(s)
  if (/^\d+$/.test(t)) {
    return new RegExp(`(?<!\\d)${t}(?!\\d)`).test(s)
  }
  return s.includes(t)
}

export function exerciseContext(ex: SearchableExercise | null | undefined): ExerciseSearchContext | null {
  if (!ex) return null
  const primary = primaryMuscleOf(ex)
  const secondaries = secondaryMusclesOf(ex)
  const primaryName = (primary && muscleName(primary)) || ''
  const rawSm = smOf(ex)
  return { primary, secondaries, primaryName, rawSm }
}

export function tokenMatchesExercise(token: string, ex: SearchableExercise, ctx: ExerciseSearchContext | null): boolean {
  if (!ctx) return false
  const { primary: p, secondaries: s, primaryName: pName, rawSm: sm } = ctx
  const tokenSlug = canonicalMuscle(token)
  if (tokenSlug) {
    if (p === tokenSlug) return true
    if (s && s.includes(tokenSlug)) return true
  }
  if (nameIncludesToken(ex.name, token)) return true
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

export function secondaryMatchForQuery(ex: SearchableExercise | null | undefined, query: string): string | null {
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
    const matchesTitle = nameIncludesToken(titleLower, token)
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

    const slug = canonicalMuscle(rawSm.find(s => stringIncludesToken(s, token)))
    if (slug && slug !== primary) return slug
  }

  return null
}

export function matchesExerciseSearch(ex: SearchableExercise | null | undefined, query: string): boolean {
  const tokens = tokenizeSearchQuery(query)
  if (tokens.length === 0) return true
  if (!ex) return false
  const ctx = exerciseContext(ex)
  return tokens.some(token => tokenMatchesExercise(token, ex, ctx))
}

export function matchesEveryWord(ex: SearchableExercise, query: string): boolean {
  const ctx = exerciseContext(ex)
  return tokenizeSearchQuery(query).every(token => tokenMatchesExercise(token, ex, ctx))
}
