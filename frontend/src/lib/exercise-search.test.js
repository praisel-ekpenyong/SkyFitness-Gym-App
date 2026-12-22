import { describe, expect, it } from 'vitest'
import { catalogueOf } from './catalogue.ts'

const builtIns = catalogueOf([])

describe('exercise search', () => {
  it('matches keyword search across name, target, canonical muscles, secondary muscles, and equipment', async () => {
    const { matchesExerciseSearch } = await import('./exercise-search.ts')
    const bench = builtIns.get('0025')

    expect(matchesExerciseSearch(bench, '')).toBe(true)
    expect(matchesExerciseSearch(bench, 'bench')).toBe(true)
    expect(matchesExerciseSearch(bench, 'barbell')).toBe(true)
    expect(matchesExerciseSearch(bench, 'chest')).toBe(true)
    expect(matchesExerciseSearch(bench, 'triceps')).toBe(true)
    expect(matchesExerciseSearch(builtIns.get('0025'), 'deltoids')).toBe(true)
    expect(matchesExerciseSearch(bench, 'squat')).toBe(false)
  })

  it('extracts matching secondary muscle slug for search queries', async () => {
    const { secondaryMatchForQuery } = await import('./exercise-search.ts')
    const bench = builtIns.get('0025')

    expect(secondaryMatchForQuery(bench, 'triceps')).toBe('triceps')
    expect(secondaryMatchForQuery(builtIns.get('0025'), 'triceps')).toBe('triceps')
    expect(secondaryMatchForQuery(bench, 'delts')).toBe('front-delts')
    expect(secondaryMatchForQuery(bench, 'bench')).toBeNull()
    expect(secondaryMatchForQuery(bench, 'chest')).toBeNull()
    expect(secondaryMatchForQuery(bench, 'biceps')).toBeNull()
  })
})

describe('tokenized catalogue search & normalization', () => {
  it('tokenizes search queries with punctuation removal, stop-word filtering, and noise removal', async () => {
    const { tokenizeSearchQuery } = await import('./exercise-search.ts')

    expect(tokenizeSearchQuery('Dumbbell Bench Press')).toEqual(['dumbbell', 'bench', 'press'])

    expect(tokenizeSearchQuery('push-up')).toEqual(['push', 'up'])
    expect(tokenizeSearchQuery('45-degree leg-press!')).toEqual(['45', 'degree', 'leg', 'press'])

    expect(tokenizeSearchQuery('curls with band')).toEqual(['curls', 'band'])
    expect(tokenizeSearchQuery('squat on the box')).toEqual(['squat', 'box'])
    expect(tokenizeSearchQuery('press for chest')).toEqual(['press', 'chest'])

    expect(tokenizeSearchQuery('bench x')).toEqual(['bench'])
    expect(tokenizeSearchQuery('bench 1')).toEqual(['bench', '1'])
    expect(tokenizeSearchQuery('plan b')).toEqual(['plan'])

    expect(tokenizeSearchQuery('on')).toEqual(['on'])
    expect(tokenizeSearchQuery('for the')).toEqual(['for', 'the'])
    expect(tokenizeSearchQuery('a')).toEqual(['a'])
    expect(tokenizeSearchQuery('x')).toEqual(['x'])

    expect(tokenizeSearchQuery('')).toEqual([])
    expect(tokenizeSearchQuery('   ')).toEqual([])
    expect(tokenizeSearchQuery('---')).toEqual([])
    expect(tokenizeSearchQuery(null)).toEqual([])
    expect(tokenizeSearchQuery(undefined)).toEqual([])
  })

  it('matches exercises out of order, across attributes, and with hyphen normalization', async () => {
    const { matchesExerciseSearch } = await import('./exercise-search.ts')
    const bench = builtIns.get('0025')

    expect(matchesExerciseSearch(bench, 'bench barbell')).toBe(true)
    expect(matchesExerciseSearch(bench, 'press barbell bench')).toBe(true)

    expect(matchesExerciseSearch(bench, 'barbell chest')).toBe(true)
    expect(matchesExerciseSearch(bench, 'barbell pectorals')).toBe(true)

    expect(matchesExerciseSearch(bench, 'bench triceps')).toBe(true)
    expect(matchesExerciseSearch(bench, 'bench deltoids')).toBe(true)

    const pushupEx = { id: 'c-pu', name: 'Close-Grip Push-Up', tg: 'chest', bodyPart: 'chest', eq: 'body weight' }
    expect(matchesExerciseSearch(pushupEx, 'push up')).toBe(true)
    expect(matchesExerciseSearch(pushupEx, 'push-up')).toBe(true)
    expect(matchesExerciseSearch(pushupEx, 'close grip push up')).toBe(true)

    const spacePushup = { id: 'c-pu2', name: 'Push Up', tg: 'chest', bodyPart: 'chest', eq: 'body weight' }
    expect(matchesExerciseSearch(spacePushup, 'push-up')).toBe(true)
    expect(matchesExerciseSearch(spacePushup, 'push up')).toBe(true)

    expect(matchesExerciseSearch(bench, 'bench squat')).toBe(true)
    expect(matchesExerciseSearch(bench, 'unrelated bench')).toBe(true)
    expect(matchesExerciseSearch(bench, 'unrelated squat')).toBe(false)

    const bandCurl = { id: 'c-bc', name: 'Band Bicep Curl', tg: 'biceps', eq: 'band' }
    expect(matchesExerciseSearch(bandCurl, 'curls with band')).toBe(true)

    const withDesc = { id: 'c-desc', name: 'Custom Lift', tg: 'chest', bodyPart: 'chest', desc: 'Keep elbows tucked' }
    expect(matchesExerciseSearch(withDesc, 'elbows')).toBe(true)
    expect(matchesExerciseSearch(withDesc, 'tucked')).toBe(true)
  })

  it('attributes secondary muscles on tokenized queries while suppressing title and primary hits', async () => {
    const { secondaryMatchForQuery } = await import('./exercise-search.ts')
    const bench = builtIns.get('0025')

    expect(secondaryMatchForQuery(bench, 'bench triceps')).toBe('triceps')
    expect(secondaryMatchForQuery(bench, 'triceps bench')).toBe('triceps')
    expect(secondaryMatchForQuery(bench, 'barbell triceps')).toBe('triceps')

    expect(secondaryMatchForQuery(bench, 'bench delts')).toBe('front-delts')
    expect(secondaryMatchForQuery(bench, 'bench shoulders')).toBe('front-delts')

    expect(secondaryMatchForQuery(bench, 'chest')).toBeNull()
    expect(secondaryMatchForQuery(bench, 'bench chest')).toBeNull()
    expect(secondaryMatchForQuery(bench, 'pectorals')).toBeNull()

    expect(secondaryMatchForQuery(bench, 'bench press')).toBeNull()
    expect(secondaryMatchForQuery(bench, 'barbell')).toBeNull()

    expect(secondaryMatchForQuery(bench, 'triceps delts')).toBe('triceps')
  })
})

describe('what a lifter can find by typing', () => {
  const only = field => ({ id: 'only', name: 'Zed', tg: 'chest', ...field })

  it('finds an exercise by each attribute on its own', async () => {
    const { matchesExerciseSearch } = await import('./exercise-search.ts')
    expect(matchesExerciseSearch({ id: 'a', name: 'Zorbulator' }, 'zorb')).toBe(true)
    expect(matchesExerciseSearch({ id: 'a', name: 'Zed', tg: 'weirdmuscle', bodyPart: 'chest' }, 'weird')).toBe(true)
    expect(matchesExerciseSearch(only({ eq: 'kettlebell' }), 'kettle')).toBe(true)
    expect(matchesExerciseSearch(only({ bodyPart: 'waistline' }), 'waist')).toBe(true)
    expect(matchesExerciseSearch(only({ desc: 'Keep elbows tucked' }), 'tucked')).toBe(true)
    expect(matchesExerciseSearch(only({ notes: 'slow negatives' }), 'negatives')).toBe(true)
    expect(matchesExerciseSearch(only({ desc: 'from desc', notes: 'from notes' }), 'notes')).toBe(false)
    expect(matchesExerciseSearch(only({}), 'kettle')).toBe(false)
  })

  it('does not match the word "undefined" against missing fields', async () => {
    const { matchesExerciseSearch } = await import('./exercise-search.ts')
    expect(matchesExerciseSearch({ id: 'u', name: 'Zed' }, 'undefined')).toBe(false)
    expect(matchesExerciseSearch({ id: 'u', name: 'Zed', eq: null }, 'null')).toBe(false)
  })

  it('finds by the primary muscle slug and by its display name', async () => {
    const { matchesExerciseSearch } = await import('./exercise-search.ts')
    const quads = { id: 'q', name: 'Zed', tg: 'quadriceps' }
    expect(matchesExerciseSearch(quads, 'ricep')).toBe(true)
    expect(matchesExerciseSearch(quads, 'uads')).toBe(true)
    expect(matchesExerciseSearch(quads, 'chest')).toBe(false)
    expect(matchesExerciseSearch({ id: 'q', name: 'Zed', tg: 'quads' }, 'ricep')).toBe(true)
  })

  it('finds by a secondary muscle slug, display name or raw label', async () => {
    const { matchesExerciseSearch } = await import('./exercise-search.ts')
    const ex = { id: 's', name: 'Zed', tg: 'chest', sm: ['quadriceps'] }
    expect(matchesExerciseSearch(ex, 'ricep')).toBe(true)
    expect(matchesExerciseSearch(ex, 'uads')).toBe(true)
    expect(matchesExerciseSearch({ ...ex, sm: ['pecs thing'] }, 'thing')).toBe(true)
    expect(matchesExerciseSearch(ex, 'ricepz')).toBe(false)
  })

  it('maps muscle aliases to the muscle only where the exercise really works it', async () => {
    const { matchesExerciseSearch } = await import('./exercise-search.ts')
    expect(matchesExerciseSearch({ id: 'p', name: 'Press', tg: 'deltoids' }, 'shoulders')).toBe(true)
    expect(matchesExerciseSearch({ id: 's', name: 'Press', tg: 'chest', sm: ['deltoids'] }, 'shoulders')).toBe(true)
    expect(matchesExerciseSearch({ id: 'n', name: 'Press', tg: 'chest' }, 'shoulders')).toBe(false)
    expect(matchesExerciseSearch({ id: 'x', name: 'Foo' }, 'zzz')).toBe(false)
  })

  it('treats a number as a whole number, not a fragment of a longer one', async () => {
    const { matchesExerciseSearch } = await import('./exercise-search.ts')
    const press = { id: 'n', name: '45 degree leg press', tg: 'quadriceps' }
    expect(matchesExerciseSearch(press, '45')).toBe(true)
    expect(matchesExerciseSearch(press, '5')).toBe(false)
    expect(matchesExerciseSearch({ id: 'n', name: 'Plan 5x5' }, '5')).toBe(true)
    expect(matchesExerciseSearch({ id: 'n', name: 'Level 145' }, '45')).toBe(false)
    expect(matchesExerciseSearch({ id: 'n', name: 'Level 450' }, '45')).toBe(false)
    expect(matchesExerciseSearch({ id: 'n', name: 'Level 450' }, '450')).toBe(true)
  })

  it('still matches inside words when the token only starts or ends with a digit', async () => {
    const { matchesExerciseSearch } = await import('./exercise-search.ts')
    expect(matchesExerciseSearch({ id: 'n', name: 'box x50 jump' }, 'x5')).toBe(true)
    expect(matchesExerciseSearch({ id: 'n', name: 'jump 5x9' }, '5x')).toBe(true)
    expect(matchesExerciseSearch({ id: 'n', name: 'bench5' }, 'bench')).toBe(true)
    expect(matchesExerciseSearch({ id: 'n', name: 'bench5' }, 'bench5')).toBe(true)
  })

  it('treats a missing exercise as matching only the empty search', async () => {
    const { matchesExerciseSearch, secondaryMatchForQuery } = await import('./exercise-search.ts')
    expect(matchesExerciseSearch(null, '')).toBe(true)
    expect(matchesExerciseSearch(null, 'bench')).toBe(false)
    expect(matchesExerciseSearch(undefined, 'bench')).toBe(false)
    expect(secondaryMatchForQuery(null, 'bench')).toBeNull()
    expect(secondaryMatchForQuery('bench', 'bench')).toBeNull()
    expect(matchesExerciseSearch('bench', 'bench')).toBe(false)
  })

  it('drops every joining word from a longer query', async () => {
    const { tokenizeSearchQuery } = await import('./exercise-search.ts')
    for (const w of ['with', 'on', 'in', 'for', 'the', 'to', 'at', 'and', 'or', 'an']) {
      expect(tokenizeSearchQuery(`bench ${w} press`), w).toEqual(['bench', 'press'])
      expect(tokenizeSearchQuery(w), w).toEqual([w])
    }
  })

  it('finds a muscle by a display name the slug does not contain', async () => {
    const { matchesExerciseSearch, secondaryMatchForQuery } = await import('./exercise-search.ts')
    expect(matchesExerciseSearch({ id: 't', name: 'Zed', tg: 'tibialis' }, 'shin')).toBe(true)
    const ex = { id: 't', name: 'Zed', tg: 'chest', sm: ['tibialis'] }
    expect(matchesExerciseSearch(ex, 'shin')).toBe(true)
    expect(secondaryMatchForQuery(ex, 'shin')).toBe('tibialis')
  })

  it('splits a query on any run of spaces', async () => {
    const { tokenizeSearchQuery } = await import('./exercise-search.ts')
    expect(tokenizeSearchQuery('  bench   press\tflat ')).toEqual(['bench', 'press', 'flat'])
    expect(tokenizeSearchQuery('push-up')).toEqual(['push', 'up'])
  })
})

describe('which secondary muscle a search is credited to', () => {
  it('does not credit a muscle when the name already matches the same word', async () => {
    const { secondaryMatchForQuery } = await import('./exercise-search.ts')
    const ex = { id: 't', name: 'Triceps pushdown', tg: 'chest', sm: ['triceps'] }
    expect(secondaryMatchForQuery(ex, 'triceps')).toBeNull()
    expect(secondaryMatchForQuery({ ...ex, name: 'Zed' }, 'triceps')).toBe('triceps')
    expect(secondaryMatchForQuery(ex, 'zzz')).toBeNull()
    expect(secondaryMatchForQuery(ex, '')).toBeNull()
  })

  it('does not credit a secondary when the same word names the primary muscle', async () => {
    const { secondaryMatchForQuery } = await import('./exercise-search.ts')
    const ex = { id: 'd', name: 'Zed', tg: 'front-delts', sm: ['rear-delts'] }
    expect(secondaryMatchForQuery(ex, 'delts')).toBeNull()
    expect(secondaryMatchForQuery(ex, 'rear')).toBe('rear-delts')
  })

  it('does not credit the primary muscle through its raw secondary label', async () => {
    const { secondaryMatchForQuery } = await import('./exercise-search.ts')
    const ex = { id: 'p', name: 'Zed', tg: 'chest', sm: ['pectorals'] }
    expect(secondaryMatchForQuery(ex, 'pector')).toBeNull()
    const back = { id: 'b', name: 'Zed', tg: 'lats', sm: ['pectorals'] }
    expect(secondaryMatchForQuery(back, 'pector')).toBe('chest')
  })

  it('does not credit a secondary when the target-group text already matches the word', async () => {
    const { secondaryMatchForQuery } = await import('./exercise-search.ts')
    const ex = { id: 'r', name: 'Zed', tg: 'rear', bodyPart: 'chest', sm: ['rear-delts'] }
    expect(secondaryMatchForQuery(ex, 'rear')).toBeNull()
    expect(secondaryMatchForQuery({ ...ex, tg: 'other' }, 'rear')).toBe('rear-delts')
  })

  it('matches a secondary by display name as well as slug', async () => {
    const { secondaryMatchForQuery } = await import('./exercise-search.ts')
    const ex = { id: 'q', name: 'Zed', tg: 'chest', sm: ['quadriceps'] }
    expect(secondaryMatchForQuery(ex, 'uads')).toBe('quadriceps')
    expect(secondaryMatchForQuery(ex, 'ricep')).toBe('quadriceps')
  })
})
