import { PROFILE_CLEAN, isReminderPatch } from './profile/fields.ts'
import { assertProfileInvariants } from './profile/invariants.ts'
import { setReminder } from './reminder-days.ts'
import { switchUnit } from './units.ts'
import { DEV } from './env.ts'
import type { Profile, Reminder, Unit } from './types.ts'

const SETTABLE = [
  'restSec', 'keepAwake', 'sound', 'effort', 'theme', 'body', 'accent', 'gifSize',
  'displayName', 'sex', 'birthYear', 'targetW', 'lastExport',
] as const
type SettableField = typeof SETTABLE[number]
export type FieldChange = { [F in SettableField]: { field: F, value: Profile[F] } }[SettableField]

interface CommandFields {
  setField: FieldChange
  switchUnit: { unit: Unit }
  setReminder: { patch: Partial<Reminder>, tz: string }
}
type CommandType = keyof CommandFields
type CommandOf<K extends CommandType> = { type: K } & CommandFields[K]
export type ProfileCommand = { [K in CommandType]: CommandOf<K> }[CommandType]
export interface ProfileResult { ok: boolean }

const COMMANDS: { [K in CommandType]: (S: Profile, command: CommandOf<K>, now: number) => boolean } = {
  setField(S, { field, value }, now) {
    if (!SETTABLE.includes(field) || PROFILE_CLEAN[field](value, now) !== value) return false
    Object.assign(S, { [field]: value })
    return true
  },
  switchUnit: (S, { unit }) => PROFILE_CLEAN.unit(unit) === unit && switchUnit(S, unit),
  setReminder(S, { patch, tz }) {
    if (!isReminderPatch(patch, tz)) return false
    setReminder(S, patch, tz)
    return true
  },
}

const run = <K extends CommandType>(S: Profile, command: CommandOf<K>, now: number): boolean => COMMANDS[command.type](S, command, now)

export function actProfile(S: Profile, command: ProfileCommand, now: number): ProfileResult {
  if (!Object.hasOwn(COMMANDS, command?.type)) throw new Error(`Unknown Profile command: ${command?.type}`)
  const res = { ok: run(S, command, now) }
  if (DEV) assertProfileInvariants(S)
  return res
}
