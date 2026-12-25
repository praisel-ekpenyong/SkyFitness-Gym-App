import { describe, expect, it } from 'vitest'
import { DEF, RESTORE_TOP_KEYS } from './index.ts'

const EXPECTED_RESTORE_KEYS = [
  'accent', 'askWeighIn', 'birthYear', 'body', 'bodyweight', 'customEx', 'dayPlan',
  'displayName', 'effort', 'favorites', 'gifSize', 'keepAwake',
  'lastExport', 'reminder', 'restSec', 'routines', 'schemaVersion', 'sex',
  'showRir', 'sound', 'streakRule', 'targetW', 'theme', 'trainingStyle',
  'unit', 'volumeRanges', 'week', 'workouts',
]

describe('restore keys', () => {
  it('restores the known fields but not the in-flight Active workout', () => {
    expect([...RESTORE_TOP_KEYS].sort()).toEqual(EXPECTED_RESTORE_KEYS)
  })

  it('adds the legacy streakRule and showRir keys that are not Profile fields', () => {
    for (const key of ['streakRule', 'showRir']) {
      expect(DEF).not.toHaveProperty(key)
      expect(RESTORE_TOP_KEYS).toContain(key)
    }
  })
})
