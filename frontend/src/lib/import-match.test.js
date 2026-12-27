import { describe, it, expect } from 'vitest'
import { parseImport } from './import-csv.ts'
import { catalogueOf } from './catalogue.ts'

const builtIns = catalogueOf([])

const workoutsOf = (csv, catalogue = builtIns) =>
  /** @type {import('./import-csv.ts').ParsedWorkoutsImport} */ (parseImport(csv, catalogue, { unit: 'kg' }))

const resolveId = (name) => {
  const parsed = workoutsOf(`Date,Exercise,Weight,Reps\n2026-08-08,${name},60,5`)
  if (!parsed.workouts.length) return null
  const entry = parsed.workouts[0].entries[0]
  return parsed.customEx.some(c => c.id === entry.id) ? null : entry.id
}

const MAPS = {
  Treadmill: '3666',
  'Goblet Squat': '1760',
  Cycling: '2331',
  'Cable Core Pallof Press': '0979',
  Elliptical: '2141',
  'Stationary Bike': '2138',
}

const NICKNAMES = {
  'barbell bench press': ['Flat Bench Press', 'Barbell Bench Presses'],
  'barbell incline bench press': ['Incline Bench Press'],
  'barbell decline bench press': ['Decline Bench Press'],
  'barbell full squat': ['Back Squat'],
  'barbell front squat': ['Front Squat'],
  'barbell romanian deadlift': ['Romanian Deadlift'],
  'cable lat pulldown full range of motion': ['Lat Pulldown', 'Lat Pull Down', 'Pulldown', 'Lat Pulldown Variation'],
  'barbell shrug': ['Shrug', 'Shrugs'],
  'barbell seated overhead press': ['Military Press', 'Shoulder Press'],
  'barbell bent over row': ['Bent Over Row', 'BB Row'],
  'dumbbell one arm bent-over row': ['Dumbbell Row', 'One Arm Dumbbell Row'],
  'lever lying leg curl': ['Leg Curl', 'Leg Curls'],
  'lever leg extension': ['Leg Extensions'],
  'lever back extension': ['Back Extension'],
  'sled 45° leg press': ['Leg Press'],
  'barbell standing calf raise': ['Calf Raise', 'Standing Calf Raise', 'Calf Raises'],
  'barbell seated calf raise': ['Seated Calf Raise'],
  'dumbbell lateral raise': ['Lateral Raise', 'Side Raise'],
  'dumbbell lying rear lateral raise': ['Reverse Fly', 'Rear Delt Fly'],
  'dumbbell biceps curl': ['Bicep Curl'],
  'dumbbell hammer curl': ['Hammer Curls'],
  'barbell preacher curl': ['Preacher Curl'],
  'cable triceps pushdown (v-bar)': ['Tricep Pushdown', 'Pushdown'],
  'barbell lying triceps extension skull crusher': ['Skullcrusher', 'Skull Crusher'],
  'barbell lying triceps extension': ['Lying Triceps Extension'],
  'barbell lunge': ['Lunge', 'Lunges'],
  'cable standing up straight crossovers': ['Cable Crossover', 'Cable Cross Over'],
  'cable seated wide-grip row': ['Seated Cable Row - V Grip (Cable)'],
  'walking on incline treadmill': ['Treadmill Walk', 'Treadmill Run'],
  'stationary bike run v. 3': ['Exercise Bike'],
  'band horizontal pallof press': ['Pallof Press', 'Cable Pallof Press', 'Core Pallof Press'],
  'kettlebell swing': ['KB Swing'],
  'kettlebell goblet squat': ['KB Goblet Squat'],
  'push-up': ['Push Up', 'Push Ups'],
  'chest dip': ['Chest Dips'],
  'bodyweight drop jump squat': ['BW Drop Jump Squat'],
  'chin-up': ['Chin Up', 'Chin Ups'],
  'ez barbell curl': ['EZ Bar Curl'],
}

describe('foreign exercise names resolve to the catalogue', () => {
  for (const [name, id] of Object.entries(MAPS)) {
    it(`maps "${name}" to ${id}`, () => {
      expect(resolveId(name)).toBe(id)
      expect(builtIns.get(id)).toBeTruthy()
    })
  }

  it.each(Object.entries(NICKNAMES))('knows %s by its other names', (name, written) => {
    expect(written.map(other => builtIns.get(resolveId(other))?.name)).toEqual(written.map(() => name))
  })

  it('keeps the qualified variants distinct', () => {
    expect(resolveId('Kettlebell Goblet Squat')).toBe('0534')
    expect(resolveId('Dumbbell Goblet Squat')).toBe('1760')
  })

  it('ignores word order and case', () => {
    expect(resolveId('Squat (Barbell)')).toBe(resolveId('Barbell Squat'))
  })

  it('leaves the established aliases alone', () => {
    expect(resolveId('Bench Press')).toBe('0025')
    expect(resolveId('Squat')).toBe('0043')
    expect(resolveId('Barbell Row')).toBe('0027')
    expect(resolveId('Deadlift')).toBe('0032')
  })

  it('resolves abbreviation aliases no catalogue name contains', () => {
    expect(resolveId('ohp')).toBe('0091')
    expect(resolveId('rdl')).toBe('0085')
  })

  it.each([
    ['Bench Press (Smith Machine)', 'smith bench press'],
    ['Squat (Smith Machine)', 'smith squat'],
    ['Decline Bench Press (Smith Machine)', 'smith decline bench press'],
    ['Chest Press (Machine)', 'lever chest press'],
    ['Bicep Curl (Dumbbell)', 'dumbbell biceps curl'],
    ['Bicep Curl (Barbell)', 'barbell curl'],
    ['Bicep Curl (EZ Bar)', 'ez barbell curl'],
    ['Bicep Curl (Cable)', 'cable curl'],
    ['Bicep Curl (Machine)', 'lever bicep curl'],
    ['Squats', 'barbell full squat'],
    ['Split Squats', 'split squats'],
    ['Seated Leg Curl', 'lever seated leg curl'],
    ['Lying Leg Curl', 'lever lying leg curl'],
  ])('reads %s as %s', (written, name) => {
    expect(builtIns.get(resolveId(written))?.name).toBe(name)
  })

  it.each(['Squat (Bodyweight)', 'Bodyweight Squats', 'BW Squat'])('adds %s as the lifter\'s own, since the library has no plain one', name => {
    expect(resolveId(name)).toBeNull()
  })

  it('still refuses to guess', () => {
    expect(resolveId('Some Movement I Invented')).toBe(null)
    expect(resolveId('')).toBe(null)
  })
})

describe('names the word match cannot read stay distinct', () => {
  const importNames = (...names) => {
    const rows = names.map(name => `2026-08-08,${name},60,5`).join('\n')
    const parsed = workoutsOf(`Date,Exercise,Weight,Reps\n${rows}`)
    return parsed.workouts[0].entries
  }

  it.each([
    ['Cyrillic', 'Жим лёжа', 'Приседания'],
    ['Chinese', '卧推', '深蹲'],
    ['digits shared across scripts', 'Жим 1', 'Присед 1'],
    ['accented Latin', 'Bär', 'Bör'],
    ['symbols only', '💪', '🏃'],
  ])('%s', (_, first, second) => {
    expect(importNames(first, second)).toHaveLength(2)
  })

  it('still groups one non-Latin name across case and spacing', () => {
    expect(importNames('Жим лёжа', 'жим  ЛЁЖА')).toHaveLength(1)
  })

  it('does not match a library exercise on the Latin fragment of a non-Latin name', () => {
    expect(resolveId('Жим bench press')).toBe(null)
  })

  it('reuses the custom exercise it created on a second import', () => {
    const csv = 'Date,Exercise,Weight,Reps\n2026-08-08,Жим лёжа,60,5\n2026-08-08,Приседания,80,5'
    const first = workoutsOf(csv)
    const second = workoutsOf(csv, catalogueOf(first.customEx))
    expect(second.workouts[0].entries.map(e => e.id)).toEqual(first.workouts[0].entries.map(e => e.id))
    expect(second.customEx).toEqual([])
  })
})

describe('a row goes to the same exercise whatever the row order', () => {
  const custom = (id, name) => ({ id, name, bodyPart: 'chest', eq: 'custom', custom: true })
  const importInto = (customs, names) => {
    const rows = names.map((name, i) => `2026-08-08,${name},${60 + i},5`).join('\n')
    return workoutsOf(`Date,Exercise,Weight,Reps\n${rows}`, catalogueOf(customs))
  }
  const idsByWeight = (parsed) => Object.fromEntries(parsed.workouts[0].entries
    .flatMap(entry => entry.sets.map(set => [set.weight, entry.id])))
  const idsOf = (customs, names) => {
    const byWeight = idsByWeight(importInto(customs, names))
    return Object.fromEntries(names.map((name, i) => [name, byWeight[60 + i]]))
  }

  const bench = [custom('c_bench', 'bench press')]

  it.each([
    [['bench press', 'Press Bench']],
    [['Press Bench', 'bench press']],
  ])('keeps an exact custom name apart from a built-in spelling: %j', (names) => {
    expect(idsOf(bench, names)).toEqual({ 'bench press': 'c_bench', 'Press Bench': '0025' })
    expect(importInto(bench, names)).toMatchObject({ matched: 2, matchedSets: 2, created: 0, customEx: [], unmatchedNames: [] })
  })

  it('sends a built-in spelling to the built-in on its own', () => {
    expect(idsOf(bench, ['Press Bench'])).toEqual({ 'Press Bench': '0025' })
  })

  it('joins a saved custom exercise by its words when no built-in matches', () => {
    const parsed = importInto([custom('c_zorp', 'zorp lift')], ['Lift Zorp'])
    expect(idsByWeight(parsed)).toEqual({ 60: 'c_zorp' })
    expect(parsed).toMatchObject({ matched: 1, matchedSets: 1, created: 0, customEx: [], unmatchedNames: [] })
  })

  it.each([
    [['Zorp Lift', 'Lift Zorp']],
    [['Lift Zorp', 'Zorp Lift']],
  ])('creates nothing on a second import: %j', (names) => {
    const first = importInto([], ['Zorp Lift', 'Lift Zorp'])
    expect(first.customEx).toHaveLength(1)
    const second = importInto(first.customEx, names)
    expect(second.customEx).toEqual([])
    expect(Object.values(idsByWeight(second))).toEqual([first.customEx[0].id, first.customEx[0].id])
  })

  it('gives an inexact spelling to the oldest of two custom exercises with the same words', () => {
    const both = [custom('c_old', 'zorp lift'), custom('c_new', 'lift zorp')]
    expect(idsOf(both, ['Lift Zorp', 'Zorp  lift', 'Zorp (Lift)'])).toEqual({
      'Lift Zorp': 'c_new', 'Zorp  lift': 'c_old', 'Zorp (Lift)': 'c_old',
    })
  })

  it('counts each kind of row in a mixed file', () => {
    const parsed = importInto(bench, ['Press Bench', 'bench press', 'Zorp Lift', 'Lift Zorp'])
    expect(parsed).toMatchObject({ matched: 2, matchedSets: 2, created: 1, unmatchedNames: ['Zorp Lift'] })
  })
})
