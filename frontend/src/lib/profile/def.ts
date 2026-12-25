import { DEFAULT_STYLE } from '../volume-ranges.ts'
import { SCHEMA_VERSION } from './upgrades.ts'

import type { Profile } from '../types.ts'

export const DEF: Profile = {
  schemaVersion: SCHEMA_VERSION,

  unit: 'kg',
  restSec: 90,
  sound: true,
  keepAwake: true,
  askWeighIn: true,
  theme: 'dark',
  accent: 'lime',
  body: 'male',
  targetW: null,

  bodyweight: [],
  routines: [],
  week: {},
  dayPlan: {},
  workouts: [],
  active: null,
  customEx: [],
  gifSize: 'full',
  favorites: [],


  reminder: { on: false, time: '08:00', tz: null },

  effort: null,

  lastExport: null,

  displayName: null,

  sex: null,
  birthYear: null,

  trainingStyle: DEFAULT_STYLE,
  volumeRanges: {}
}
