import { describe, expect, it } from 'vitest'
import { queryCatalogue } from './catalogue-query.ts'

const exercise = (id, name, muscle, equipment, secondary = []) => ({
  id,
  name: name,
  tg: muscle,
  sm: secondary,
  bodyPart: muscle === 'cardio' ? 'cardio' : 'chest',
  eq: equipment,
  custom: true,
})

describe('Catalogue query', () => {
  it('returns matching Catalogue rows and equipment choices', () => {
    const profile = {
      customEx: [
        exercise('custom-a', 'Architecture specimen press', 'pectorals', 'barbell'),
        exercise('custom-b', 'Architecture specimen fly', 'pectorals', 'cable'),
        exercise('custom-c', 'Unrelated row', 'lats', 'body weight'),
      ],
      favorites: [],
      routines: [],
      workouts: [],
    }

    const result = queryCatalogue({
      profile,
      scope: { kind: 'all' },
      search: 'architecture specimen',
      equipment: '',
    })

    expect({
      ids: result.rows.map(row => row.exercise.id),
      equipmentOptions: result.equipmentOptions,
      effectiveEquipment: result.effectiveEquipment,
    }).toEqual({
      ids: ['custom-a', 'custom-b'],
      equipmentOptions: ['barbell', 'cable'],
      effectiveEquipment: '',
    })
  })

  it('filters by Muscle filter and attributes Secondary muscle matches', () => {
    const profile = {
      customEx: [
        exercise('secondary-hit', 'Architecture compound press', 'chest', 'barbell', ['biceps']),
        exercise('primary-hit', 'Architecture curl', 'biceps', 'dumbbell'),
        exercise('miss', 'Architecture squat', 'quadriceps', 'barbell'),
      ],
      favorites: [],
      routines: [],
      workouts: [],
    }

    const result = queryCatalogue({
      profile,
      scope: { kind: 'muscle', muscle: 'biceps' },
      search: 'architecture',
      equipment: '',
    })

    expect(result.rows.map(row => ({
      id: row.exercise.id,
      primaryMuscle: row.primaryMuscle,
      secondaryMatch: row.secondaryMatch,
    }))).toEqual([
      { id: 'secondary-hit', primaryMuscle: 'chest', secondaryMatch: 'biceps' },
      { id: 'primary-hit', primaryMuscle: 'biceps', secondaryMatch: null },
    ])
  })

  it('filters Favorite exercises and reports Profile usage counts', () => {
    const profile = {
      customEx: [
        exercise('favorite-hit', 'Architecture favorite', 'biceps', 'dumbbell'),
        exercise('other', 'Architecture other', 'chest', 'barbell'),
      ],
      favorites: ['favorite-hit', 'stale-favorite'],
      routines: [{ ex: [{ id: 'other' }] }],
      workouts: [{ entries: [{ id: 'other' }] }],
    }

    const result = queryCatalogue({
      profile,
      scope: { kind: 'favorites' },
      search: 'architecture',
      equipment: '',
    })

    expect({
      ids: result.rows.map(row => row.exercise.id),
      favorite: result.rows[0].favorite,
      usageCount: result.rows[0].usageCount,
      favoriteCount: result.favoriteCount,
      chosenCount: result.chosenCount,
    }).toEqual({
      ids: ['favorite-hit'],
      favorite: true,
      usageCount: 0,
      favoriteCount: 2,
      chosenCount: 1,
    })
  })

  it('sorts Chosen exercises by usage and tolerates invalid equipment selection', () => {
    const profile = {
      customEx: [
        exercise('chosen-low', 'Architecture low use', 'chest', 'barbell'),
        exercise('chosen-high', 'Architecture high use', 'chest', 'cable'),
      ],
      favorites: [],
      routines: [{ ex: [{ id: 'chosen-low' }, { id: 'chosen-high' }, { id: 'chosen-high' }] }],
      workouts: [],
    }

    const result = queryCatalogue({
      profile,
      scope: { kind: 'chosen' },
      search: 'architecture',
      equipment: 'not-present',
    })

    expect({
      ids: result.rows.map(row => row.exercise.id),
      usage: result.rows.map(row => row.usageCount),
      equipmentOptions: result.equipmentOptions,
      effectiveEquipment: result.effectiveEquipment,
    }).toEqual({
      ids: ['chosen-high', 'chosen-low'],
      usage: [2, 1],
      equipmentOptions: ['barbell', 'cable'],
      effectiveEquipment: '',
    })
  })

  it('attributes a secondary muscle when the search matches its canonical name', () => {
    const profile = {
      customEx: [exercise('secondary-search', 'Architecture press', 'chest', 'barbell', ['biceps'])],
      favorites: [],
      routines: [],
      workouts: [],
    }

    const result = queryCatalogue({
      profile,
      scope: { kind: 'all' },
      search: 'biceps',
      equipment: '',
    })

    const row = result.rows.find(r => r.exercise.id === 'secondary-search')
    expect(row?.secondaryMatch).toBe('biceps')
  })

  it('reports the full catalogue size independently of scope, search, and equipment', () => {
    const profile = {
      customEx: [exercise('custom-a', 'Architecture press', 'chest', 'barbell')],
      favorites: [],
      routines: [],
      workouts: [],
    }

    const filtered = queryCatalogue({
      profile,
      scope: { kind: 'favorites' },
      search: 'nothing matches this string',
      equipment: 'barbell',
    })
    expect(filtered.rows).toEqual([])

    const unfiltered = queryCatalogue({ profile, scope: { kind: 'all' }, search: '', equipment: '' })
    expect(unfiltered.rows.length).toBeGreaterThan(0)
    expect(filtered.catalogueCount).toBe(unfiltered.catalogueCount)
    expect(filtered.catalogueCount).toBeGreaterThan(filtered.rows.length)
    expect(unfiltered.catalogueCount).toBe(unfiltered.rows.length)
  })

  it('can suppress search-based secondary attribution while keeping muscle-filter attribution', () => {
    const profile = {
      customEx: [
        exercise('secondary-search', 'Architecture press', 'chest', 'barbell', ['biceps']),
        exercise('secondary-filter', 'Architecture curl', 'chest', 'cable', ['biceps']),
      ],
      favorites: [],
      routines: [],
      workouts: [],
    }

    const searched = queryCatalogue({
      profile,
      scope: { kind: 'all' },
      search: 'biceps',
      equipment: '',
      searchAttribution: false,
    })
    expect(searched.rows.find(row => row.exercise.id === 'secondary-search')?.secondaryMatch).toBeNull()

    const filtered = queryCatalogue({
      profile,
      scope: { kind: 'muscle', muscle: 'biceps' },
      search: '',
      equipment: '',
      searchAttribution: false,
    })
    const ids = filtered.rows.map(row => row.exercise.id)
    expect(ids).toContain('secondary-search')
    expect(ids).toContain('secondary-filter')
    expect(filtered.rows.find(r => r.exercise.id === 'secondary-filter')?.secondaryMatch).toBe('biceps')
    expect(filtered.rows.find(r => r.exercise.id === 'secondary-search')?.secondaryMatch).toBe('biceps')
  })

  it('treats missing legacy Profile collections as empty', () => {
    const result = queryCatalogue({
      profile: { customEx: null, favorites: null, routines: null, workouts: null },
      scope: { kind: 'favorites' },
      search: 'anything',
      equipment: '',
    })

    expect({
      rows: result.rows,
      equipmentOptions: result.equipmentOptions,
      favoriteCount: result.favoriteCount,
      chosenCount: result.chosenCount,
    }).toEqual({ rows: [], equipmentOptions: [], favoriteCount: 0, chosenCount: 0 })
  })

  it('ranks exact phrase, out-of-order, partial, and hyphenated title matches through queryCatalogue', () => {
    const profile = {
      customEx: [
        exercise('partial', 'Dumbbell Fly', 'chest', 'dumbbell'),
        exercise('out-of-order', 'Bench Press Dumbbell', 'chest', 'dumbbell'),
        exercise('exact', 'Dumbbell Bench Press', 'chest', 'dumbbell', ['triceps']),
        exercise('hyphenated', 'Dumbbell Push-Up', 'chest', 'dumbbell'),
      ],
      favorites: [],
      routines: [],
      workouts: [],
    }

    const byQuery = (search) => queryCatalogue({
      profile,
      scope: { kind: 'all' },
      search,
      equipment: '',
    }).rows.filter(row => row.exercise.custom).map(row => row.exercise.id)

    expect(byQuery('dumbbell bench')).toEqual(['exact', 'out-of-order'])
    expect(byQuery('dumbbell bench zzz')).toEqual(['out-of-order', 'exact', 'partial', 'hyphenated'])
    expect(byQuery('dumbbell push up')[0]).toBe('hyphenated')
  })

  it('ranks exercises by relevance score in all scope across full, out-of-order, and cross-attribute queries', () => {
    const profile = {
      customEx: [
        exercise('ex-1', 'Barbell Bench Press', 'chest', 'barbell', ['triceps', 'deltoids']),
        exercise('ex-2', 'Dumbbell Bench Press', 'chest', 'dumbbell', ['triceps']),
        exercise('ex-3', 'Incline Dumbbell Bench Press', 'chest', 'dumbbell', ['triceps', 'deltoids']),
        exercise('ex-4', 'Barbell Back Squat', 'quadriceps', 'barbell', ['gluteal', 'hamstring']),
      ],
      favorites: [],
      routines: [],
      workouts: [],
    }

    const disjunctiveResult = queryCatalogue({
      profile,
      scope: { kind: 'all' },
      search: 'incline dumbbell bench press',
      equipment: '',
    })
    const disjunctiveIds = disjunctiveResult.rows.map(r => r.exercise.id).filter(id => id.startsWith('ex-'))
    expect(disjunctiveIds).toEqual(['ex-3'])

    const outOfOrderResult = queryCatalogue({
      profile,
      scope: { kind: 'all' },
      search: 'bench dumbbell',
      equipment: '',
    })
    const outOfOrderIds = outOfOrderResult.rows.map(r => r.exercise.id).filter(id => id.startsWith('ex-'))
    expect(outOfOrderIds).toEqual(['ex-2', 'ex-3'])

    const crossAttributeResult = queryCatalogue({
      profile,
      scope: { kind: 'all' },
      search: 'barbell chest',
      equipment: '',
    })
    const crossAttributeIds = crossAttributeResult.rows.map(r => r.exercise.id).filter(id => id.startsWith('ex-'))
    expect(crossAttributeIds).toEqual(['ex-1', 'ex-4'])

  })

  it('ranks chosen scope by search relevance when query is present, tie-breaking by usage count', () => {
    const profile = {
      customEx: [
        exercise('ex-popular-low-rel', 'Barbell Squat', 'quadriceps', 'barbell'),
        exercise('ex-rare-high-rel-1', 'Dumbbell Bench Press', 'chest', 'dumbbell'),
        exercise('ex-rare-high-rel-2', 'Incline Dumbbell Bench Press', 'chest', 'dumbbell'),
      ],
      favorites: [],
      routines: [
        {
          ex: [
            ...Array(10).fill({ id: 'ex-popular-low-rel' }),
            { id: 'ex-rare-high-rel-1' },
            ...Array(5).fill({ id: 'ex-rare-high-rel-2' }),
          ],
        },
      ],
      workouts: [],
    }

    const searchedResult = queryCatalogue({
      profile,
      scope: { kind: 'chosen' },
      search: 'dumbbell bench',
      equipment: '',
    })
    expect(searchedResult.rows.map(r => ({ id: r.exercise.id, usage: r.usageCount }))).toEqual([
      { id: 'ex-rare-high-rel-2', usage: 5 },
      { id: 'ex-rare-high-rel-1', usage: 1 },
    ])

    const tiedResult = queryCatalogue({
      profile,
      scope: { kind: 'chosen' },
      search: 'barbell bench',
      equipment: '',
    })
    expect(tiedResult.rows.map(r => r.exercise.id)).toEqual([
      'ex-popular-low-rel',
      'ex-rare-high-rel-2',
      'ex-rare-high-rel-1',
    ])

    const emptySearchResult = queryCatalogue({
      profile,
      scope: { kind: 'chosen' },
      search: '',
      equipment: '',
    })
    expect(emptySearchResult.rows.map(r => r.exercise.id)).toEqual([
      'ex-popular-low-rel',
      'ex-rare-high-rel-2',
      'ex-rare-high-rel-1',
    ])
  })

  it('attributes secondary muscle on tokenized queries in queryCatalogue rows', () => {
    const profile = {
      customEx: [
        exercise('compound-bench', 'Barbell Compound Press', 'chest', 'barbell', ['triceps', 'deltoids']),
      ],
      favorites: [],
      routines: [],
      workouts: [],
    }

    const result = queryCatalogue({
      profile,
      scope: { kind: 'all' },
      search: 'compound triceps',
      equipment: '',
    })
    const row = result.rows.find(r => r.exercise.id === 'compound-bench')
    expect(row?.secondaryMatch).toBe('triceps')

    const titleOnlyResult = queryCatalogue({
      profile,
      scope: { kind: 'all' },
      search: 'compound press',
      equipment: '',
    })
    const titleRow = titleOnlyResult.rows.find(r => r.exercise.id === 'compound-bench')
    expect(titleRow?.secondaryMatch).toBeNull()

    const suppressedResult = queryCatalogue({
      profile,
      scope: { kind: 'all' },
      search: 'compound triceps',
      equipment: '',
      searchAttribution: false,
    })
    const suppressedRow = suppressedResult.rows.find(r => r.exercise.id === 'compound-bench')
    expect(suppressedRow?.secondaryMatch).toBeNull()
  })

  it('ownFirst puts starred, then most-used exercises ahead of the catalogue order when browsing', () => {
    const profile = {
      customEx: [],
      favorites: ['0043'],
      routines: [{ id: 'r', ex: [{ id: '0025' }] }],
      workouts: [{ date: '2026-01-01', entries: [{ id: '0025', sets: [] }] }],
    }
    const ids = queryCatalogue({ profile, scope: { kind: 'all' }, ownFirst: true }).rows.map(r => r.exercise.id)
    expect(ids.slice(0, 2)).toEqual(['0043', '0025'])
    const plain = queryCatalogue({ profile, scope: { kind: 'all' } }).rows.map(r => r.exercise.id)
    expect(plain.indexOf('0043')).toBeGreaterThan(1)
  })
})


describe('Catalogue query everyday words', () => {
  const named = search => queryCatalogue({ search }).rows.map(row => row.exercise.name)

  it.each([['running', /\brun\b/], ['jogging', /\brun\b/], ['run', /\brun\b/], ['rowing', /\brows?\b/], ['cycling', /\bbike\b/]])('finds %s as a whole word', (search, word) => {
    const names = named(search)
    expect(names.length).toBeGreaterThan(1)
    expect(names.filter(name => !word.test(name))).toEqual([])
  })

  it('still finds an exercise the lifter named with the everyday word', () => {
    const customEx = [{ id: 'c1', name: 'Morning jogging', custom: true, tg: 'cardio', sm: [], bodyPart: 'cardio' }]
    expect(queryCatalogue({ profile: /** @type {any} */ ({ customEx }), search: 'jogging' }).rows.map(row => row.exercise.id)).toContain('c1')
  })
})

describe('Catalogue query usage count', () => {
  const countingWorkout = (counter, ids) => ({
    get entries() {
      counter.reads++
      return ids.map(id => ({ id }))
    },
  })

  it('walks the same Workouts array once across repeated queries', () => {
    const counter = { reads: 0 }
    const workouts = [countingWorkout(counter, ['custom-a']), countingWorkout(counter, ['custom-a'])]
    const profile = {
      customEx: [exercise('custom-a', 'Specimen press', 'pectorals', 'barbell')],
      favorites: [],
      routines: [{ ex: [{ id: 'custom-a' }] }],
      workouts,
    }

    const first = queryCatalogue({ profile, scope: { kind: 'chosen' }, search: '' })
    queryCatalogue({ profile, scope: { kind: 'chosen' }, search: 's' })
    queryCatalogue({ profile, scope: { kind: 'chosen' }, search: 'sp' })

    expect(first.rows.map(row => [row.exercise.id, row.usageCount])).toEqual([['custom-a', 3]])
    expect(counter.reads).toBe(2)
  })

  it('counts afresh when the Workouts array is replaced or the Routines change', () => {
    const customEx = [exercise('custom-a', 'Specimen press', 'pectorals', 'barbell')]
    const workouts = [{ entries: [{ id: 'custom-a' }] }]
    const count = profile => queryCatalogue({ profile, scope: { kind: 'chosen' } }).rows[0]?.usageCount ?? 0

    expect(count({ customEx, routines: [], workouts })).toBe(1)
    expect(count({ customEx, routines: [{ ex: [{ id: 'custom-a' }] }], workouts })).toBe(2)
    expect(count({ customEx, routines: [], workouts: [...workouts, { entries: [{ id: 'custom-a' }] }] })).toBe(2)
  })
})

describe('Catalogue query ranking and filtering details', () => {
  const profileOf = (customEx, extra = {}) => ({ customEx, favorites: [], routines: [], workouts: [], ...extra })
  const ids = result => result.rows.map(row => row.exercise.id)
  const named = (id, name, extra = {}) => ({ id, name, tg: 'chest', bodyPart: 'chest', eq: 'barbell', custom: true, ...extra })

  it('keeps to exercises matching every word, and says so when it can only offer the closest', () => {
    const all = queryCatalogue({ search: 'lat pulldown' })
    expect(all.closest).toBe(false)
    expect(all.rows.every(row => /pulldown/i.test(row.exercise.name))).toBe(true)
    const near = queryCatalogue({ search: 'face pull' })
    expect(near.closest).toBe(true)
    expect(near.rows.length).toBeGreaterThan(0)
    expect(queryCatalogue({ search: 'zzzz' })).toMatchObject({ closest: false, rows: [] })
  })

  it.each([['abs', 'abs'], ['bicep', 'biceps'], ['calf', 'calves'], ['chest', 'chest'], ['triceps', 'triceps']])('a search for %s starts with exercises that mainly train it', (search, muscle) => {
    const { rows } = queryCatalogue({ search })
    expect(rows.slice(0, 10).map(row => row.primaryMuscle)).toEqual(Array(10).fill(muscle))
  })

  it.each([['back', 'back'], ['legs', 'upper legs'], ['shoulder', 'shoulders']])('a search for %s starts with that body group', (search, part) => {
    expect(queryCatalogue({ search }).rows[0].exercise.bodyPart).toBe(part)
  })

  it('keeps an exercise the lifter made ahead of common lifts, even where it only helps', () => {
    /** @type {any} */
    const profile = profileOf([named('mine', 'My press', { sm: ['triceps'] })])
    expect(ids(queryCatalogue({ profile, scope: { kind: 'muscle', muscle: 'triceps' }, ownFirst: true }))[0]).toBe('mine')
  })

  it('starts a group a lifter has not used with common lifts, and leaves stretches for last', () => {
    const { rows } = queryCatalogue({ scope: { kind: 'all', group: 'Legs' }, ownFirst: true })
    expect(rows.slice(0, 3).map(row => row.exercise.name)).toEqual(['barbell full squat', 'barbell deadlift', 'barbell romanian deadlift'])
    expect(rows.at(-1).exercise.name).toMatch(/stretch|circle/i)
  })

  it('ranks by how many search words match, ahead of catalogue order', () => {
    const profile = profileOf([
      named('one', 'Alpha one', { desc: 'x' }),
      named('two', 'Zulu', { desc: 'alpha bravo' }),
    ])
    expect(ids(queryCatalogue({ profile, search: 'alpha bravo zzz' }))).toEqual(['two', 'one'])
  })

  it('weighs a matched word above any number of title hits', () => {
    const profile = profileOf([
      named('title', 'Alpha beta', { desc: 'x' }),
      named('desc', 'Zulu', { desc: 'alpha beta gamma' }),
    ])
    expect(ids(queryCatalogue({ profile, search: 'alpha beta gamma zzz' }))).toEqual(['desc', 'title'])
  })

  it('prefers title hits over description hits when the same words match', () => {
    const profile = profileOf([
      named('desc', 'Zulu', { desc: 'alpha beta' }),
      named('title', 'Beta then alpha', {}),
    ])
    expect(ids(queryCatalogue({ profile, search: 'alpha beta' }))).toEqual(['title', 'desc'])
  })

  it('counts a repeated search word once', () => {
    const profile = profileOf([
      named('b', 'Bravo'),
      named('a', 'Alpha'),
    ])
    expect(ids(queryCatalogue({ profile, search: 'alpha alpha bravo' }))).toEqual(['b', 'a'])
    expect(ids(queryCatalogue({ profile, search: 'alpha alpha' }))).toEqual(['a'])
  })

  it('gives a bonus to the title containing the whole phrase', () => {
    const profile = profileOf([
      named('scrambled', 'Flarn for zorb'),
      named('phrase', 'Zorb flarn'),
    ])
    expect(ids(queryCatalogue({ profile, search: 'zorb flarn' }))).toEqual(['phrase', 'scrambled'])
  })

  it('gives the phrase bonus across punctuation and extra spaces', () => {
    const profile = profileOf([
      named('scrambled', 'Quib for wiz'),
      named('phrase', 'Wiz-Quib'),
    ])
    expect(ids(queryCatalogue({ profile, search: 'wiz quib' }))).toEqual(['phrase', 'scrambled'])
    expect(ids(queryCatalogue({ profile, search: 'wiz   quib' }))).toEqual(['phrase', 'scrambled'])
    expect(ids(queryCatalogue({ profile, search: 'wiz quib!' }))).toEqual(['phrase', 'scrambled'])
    expect(ids(queryCatalogue({ profile, search: '  wiz-quib  ' }))).toEqual(['phrase', 'scrambled'])
  })

  it('gives the phrase bonus when the title has extra spaces and punctuation', () => {
    const profile = profileOf([
      named('scrambled', 'Quib for wiz'),
      named('phrase', '  Wiz,   Quib '),
    ])
    expect(ids(queryCatalogue({ profile, search: 'wiz quib' }))).toEqual(['phrase', 'scrambled'])
  })

  it('puts own exercises ahead of equal built-in matches, then keeps catalogue order', () => {
    const profile = profileOf([
      named('c1', 'Barbell bench press clone'),
      named('c2', 'Barbell bench press twin'),
      named('c3', 'Barbell bench press third'),
    ])
    const found = ids(queryCatalogue({ profile, search: 'barbell bench press' }))
    expect(found.slice(0, 3)).toEqual(['c1', 'c2', 'c3'])
    expect(found.indexOf('0025')).toBeGreaterThan(2)
  })

  it('ranks Chosen search ties by usage, then name', () => {
    const profile = profileOf(
      [named('z', 'Zed curl'), named('b', 'Beta curl'), named('a', 'Alpha curl'), named('u', 'Used curl')],
      { routines: [{ ex: [{ id: 'u' }, { id: 'u' }, { id: 'z' }, { id: 'b' }, { id: 'a' }] }] },
    )
    expect(ids(queryCatalogue({ profile, scope: { kind: 'chosen' }, search: 'curl' }))).toEqual(['u', 'a', 'b', 'z'])
    expect(ids(queryCatalogue({ profile, scope: { kind: 'chosen' } }))).toEqual(['u', 'a', 'b', 'z'])
  })

  it('sorts equally used Chosen exercises by name with a nameless one first', () => {
    const profile = profileOf(
      [named('b', 'Beta'), { ...named('n', 'x'), name: undefined }, named('a', 'Alpha')],
      { routines: [{ ex: [{ id: 'b' }, { id: 'n' }, { id: 'a' }] }] },
    )
    expect(ids(queryCatalogue({ profile, scope: { kind: 'chosen' } }))).toEqual(['n', 'a', 'b'])
  })

  it('with ownFirst lists favourites, then most used, then catalogue order', () => {
    const profile = profileOf(
      [named('a', 'A'), named('b', 'B'), named('c', 'C'), named('d', 'D')],
      { favorites: ['d'], routines: [{ ex: [{ id: 'c' }, { id: 'c' }, { id: 'b' }] }] },
    )
    const found = ids(queryCatalogue({ profile, ownFirst: true }))
    expect(found.slice(0, 4)).toEqual(['d', 'c', 'b', 'a'])
    expect(found.indexOf('a')).toBeLessThan(found.indexOf('0025'))
  })

  it('narrows to the chosen equipment only when it is on offer', () => {
    const profile = profileOf([
      named('bar', 'Snarf bar', { eq: 'barbell' }),
      named('cab', 'Snarf cable', { eq: 'cable' }),
    ])
    const result = queryCatalogue({ profile, search: 'snarf', equipment: 'cable' })
    expect(ids(result)).toEqual(['cab'])
    expect(result.effectiveEquipment).toBe('cable')
    expect(ids(queryCatalogue({ profile, search: 'snarf', equipment: 'band' }))).toEqual(['bar', 'cab'])
  })

  it('weighs eleven title hits above a twelfth word matched only in a description', () => {
    const words = Array.from({ length: 12 }, (_, i) => `w${i + 1}`)
    const profile = profileOf([
      named('desc', 'Zulu', { desc: words.join(' ') }),
      named('title', words.slice(0, 11).join(' ')),
    ])
    expect(ids(queryCatalogue({ profile, search: words.join(' ') + ' zzz' })).slice(0, 2)).toEqual(['title', 'desc'])
  })

  it('answers a call with no arguments with the whole Catalogue', () => {
    expect(queryCatalogue().rows.length).toBe(queryCatalogue({ profile: null }).rows.length)
    expect(queryCatalogue().rows.length).toBeGreaterThan(0)
    expect(queryCatalogue().catalogueCount).toBe(queryCatalogue().rows.length)
  })

  it('search relevance outranks own-first favourites when searching', () => {
    const profile = profileOf([
      named('fav', 'Zulu', { desc: 'alpha' }),
      named('other', 'Alpha'),
    ], { favorites: ['fav'] })
    expect(ids(queryCatalogue({ profile, search: 'alpha', ownFirst: true })).slice(0, 2)).toEqual(['other', 'fav'])
  })

  it('does not credit a nameless exercise with the word "undefined" in its title', () => {
    const profile = profileOf([
      { ...named('nameless', 'x'), name: undefined, tg: 'undefinedmuscle' },
      named('titled', 'Zed undefined'),
    ])
    expect(ids(queryCatalogue({ profile, search: 'undefined' })).slice(0, 2)).toEqual(['titled', 'nameless'])
  })

  it('tolerates a missing scope, bad profile and junk entries', () => {
    const profile = profileOf([named('a', 'Alpha')], {
      workouts: [null, { entries: [{ id: 'a' }] }, {}],
      routines: [null, { ex: [{}, { id: 'a' }] }, {}],
    })
    const result = queryCatalogue({ profile, scope: null, search: 'alpha' })
    expect(ids(result)).toEqual(['a'])
    expect(result.rows[0].usageCount).toBe(2)
    expect(result.chosenCount).toBe(1)
    expect(queryCatalogue({ profile: null }).rows.length).toBe(queryCatalogue({ profile: 'junk' }).rows.length)
    expect(queryCatalogue({ profile: null }).rows.length).toBeGreaterThan(0)
  })
})
