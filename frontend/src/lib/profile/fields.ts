import { cleanSex } from '../sex.ts'
import { cleanBirthYear } from '../birth-year.ts'
import { sanitizeUnit } from '../units.ts'
import { ACCENT_KEYS } from '../format.ts'
import { trainingStyleOf, cleanVolumeRanges } from '../volume-ranges.ts'
import { DEF } from './def.ts'
import { isRecord } from './plain.ts'
import { sanitizeDisplayName } from './display-name.ts'

import type { Profile, Reminder } from '../types.ts'

const ISO_DATE = /^(\d{4}-\d{2}-\d{2})(T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?(Z|[+-]([01]\d|2[0-3]):?[0-5]\d)?)?$/

function isDateText(text: string): boolean {
  const day = ISO_DATE.exec(text)?.[1]
  if (!day) return false
  const midnight = new Date(day + 'T00:00:00Z')
  return Number.isFinite(midnight.getTime()) && midnight.toISOString().startsWith(day)
}

function isTimestamp(value: unknown): value is number | string {
  if (typeof value === 'string') return isDateText(value)
  return typeof value === 'number' && value > 0 && Number.isFinite(new Date(value).getTime())
}

const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/

const REMINDER_VALID = new Map<string, (value: unknown) => boolean>(Object.entries({
  on: value => typeof value === 'boolean',
  time: value => typeof value === 'string' && CLOCK_TIME.test(value),
  tz: value => typeof value === 'string' && value !== '',
} satisfies Record<keyof Reminder, (value: unknown) => boolean>))

export function isReminderPatch(patch: Partial<Reminder>, tz: string): boolean {
  return Object.entries({ ...patch, tz }).every(([key, value]) => REMINDER_VALID.get(key)?.(value) === true)
}

export function cleanReminder(value: unknown): Reminder {
  const stored = isRecord(value) ? value : {}
  const good = Object.entries(stored).filter(([key, v]) => REMINDER_VALID.get(key)?.(v) !== false)
  return { ...DEF.reminder, ...Object.fromEntries(good) }
}

export const PROFILE_CLEAN: {
  unit: (value: unknown) => Profile['unit']
  restSec: (value: unknown) => Profile['restSec']
  theme: (value: unknown) => Profile['theme']
  accent: (value: unknown) => Profile['accent']
  displayName: (value: unknown) => Profile['displayName']
  sex: (value: unknown) => Profile['sex']
  birthYear: (value: unknown, now: number) => Profile['birthYear']
  trainingStyle: (value: unknown) => Profile['trainingStyle']
  volumeRanges: (value: unknown) => Profile['volumeRanges']
  effort: (value: unknown) => Profile['effort']
  gifSize: (value: unknown) => Profile['gifSize']
  body: (value: unknown) => Profile['body']
  sound: (value: unknown) => Profile['sound']
  keepAwake: (value: unknown) => Profile['keepAwake']
  targetW: (value: unknown) => Profile['targetW']
  lastExport: (value: unknown) => Profile['lastExport']
} = {
  unit: value => sanitizeUnit(value),
  restSec: value => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : DEF.restSec),
  theme: value => (value === 'light' ? 'light' : DEF.theme),
  accent: value => (typeof value === 'string' && ACCENT_KEYS.includes(value) ? value : DEF.accent),
  displayName: value => (typeof value === 'string' ? sanitizeDisplayName(value) : null),
  sex: value => cleanSex(value),
  birthYear: (value, now) => cleanBirthYear(value, now),
  trainingStyle: value => trainingStyleOf({ trainingStyle: value }),
  volumeRanges: value => cleanVolumeRanges(value),
  effort: value => (value === 'none' || value === 'rir' || value === 'rpe' ? value : DEF.effort),
  gifSize: value => (value === 'mini' ? 'mini' : DEF.gifSize),
  body: value => (value === 'female' ? 'female' : DEF.body),
  sound: value => (typeof value === 'boolean' ? value : DEF.sound),
  keepAwake: value => (typeof value === 'boolean' ? value : DEF.keepAwake),
  targetW: value => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : DEF.targetW),
  lastExport: value => (isTimestamp(value) ? value : DEF.lastExport),
}

export function cleanProfileFields(raw: Profile | Record<string, unknown> | null | undefined, now: number): Record<string, unknown> {
  const values = (raw ?? {}) as Record<string, unknown>
  return Object.fromEntries(Object.entries(PROFILE_CLEAN).map(([key, clean]) => [key, clean(values[key], now)]))
}
