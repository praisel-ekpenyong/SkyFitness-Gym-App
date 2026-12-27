import { dateLocale, t } from './i18n.ts'
import { isBodyweight, isPerSide, sideReps } from './set-row.ts'
import { plannedMode, ROW_DEFAULTS } from './set-row.ts'

import type { Target, Unit } from './types.ts'
import type { Catalogue } from './catalogue.ts'

function fmtDurParts(ms: number): [string, string][] {
  const m = Math.floor(ms / 60000)
  return m >= 60 ? [[fmtNum(Math.floor(m / 60)), 'h'], [String(m % 60), 'm']] : [[fmtNum(m), ' min']]
}
export const fmtDur = (ms: number): string => fmtDurParts(ms).map(p => p.join('')).join(' ')
export const durPart = (ms: number) => (ms >= 60000 ? [fmtDur(ms)] : [])
export const fmtNum = (n: number) => (Math.round(n * 10) / 10).toLocaleString(dateLocale())
export const fmtLoad = (n: number) => (Math.round(n * 100) / 100).toLocaleString(dateLocale())
export const NBSP = '\u00a0'
export const barWidth = (value: number, whole: number): string => Math.round(Math.min(1, value / whole) * 100) + '%'
export const countUnit = (n: number, unit: string): string => (unit === t('reps') && Math.abs(n) === 1 ? t('rep') : unit)
export const fmtVol = (v: number, unit: string): string => fmtLoad(v) + NBSP + countUnit(v, unit)

export const MINUS = '\u2212'
export function fmtSigned(n: number | null | undefined, fmt: (v: number) => string = fmtNum): string {
  const v = Number(n) || 0
  const body = fmt(Math.abs(v))
  if (!/[1-9]/.test(body)) return body
  return (v < 0 ? MINUS : '+') + body
}

const PROPER: Record<string, string> = { ez: 'EZ', bosu: 'BOSU', skierg: 'SkiErg' }
const UNIT = /^(kg|lb|lbs|km\/h|min|s|h|m)$/
export function sentenceCase(s: unknown) {
  const words = String(s ?? '').split(' ')
  const fixed = words.map(w => w.replace(/[a-z]+/gi, part => PROPER[part.toLowerCase()] || part))
  const [first = ''] = fixed
  if (!UNIT.test(first) && first === words[0]) fixed[0] = first.charAt(0).toUpperCase() + first.slice(1)
  return fixed.join(' ')
}
export const exCount = (n: number) => t(n === 1 ? '{0} exercise' : '{0} exercises', n)
export const setCount = (n: number) => t(n === 1 ? '{0} set' : '{0} sets', fmtNum(n))

let lastStamp = 0
export function uid(): string {
  lastStamp = Math.max(Date.now(), lastStamp + 1)
  return lastStamp.toString(36) + Math.random().toString(36).slice(2, 7)
}

export const ACCENT_KEYS = ['lime', 'sky', 'violet', 'pink', 'teal']

const clockText = (n: number) => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')

export function fmtSec(sec: number): string {
  return clockText(Math.max(0, Math.round(Number(sec) || 0)))
}

export function fmtElapsed(sec: number) {
  const s = Math.max(0, Math.floor(Number(sec) || 0))
  const hours = Math.floor(s / 3600)
  return hours ? hours + ':' + clockText(s % 3600).padStart(5, '0') : clockText(s)
}

export function exLine(cfg: Target, unit: Unit | string, catalogue: Catalogue): string {
  const mode = plannedMode(cfg, catalogue)
  const n = cfg.sets || 1
  const load = cfg.weight ? ' · ' + (isBodyweight(cfg, catalogue) ? fmtSigned(cfg.weight, fmtLoad) : fmtLoad(cfg.weight)) + ' ' + unit : ''
  if (mode === 'cardio') {
    const body = `${cfg.min || ROW_DEFAULTS.cardio.min} min @ ${fmtNum(cfg.speed ?? ROW_DEFAULTS.cardio.speed)} km/h`
    return n > 1 ? `${n} × ${body}` : body
  }
  if (mode === 'time') return `${n} × ${fmtSec(cfg.sec || ROW_DEFAULTS.time.sec)}${load}`
  const reps = cfg.reps ?? ROW_DEFAULTS.reps.reps
  const split = isPerSide(cfg) ? ' · ' + t('{0}/side', fmtNum(sideReps(reps))) : ''
  return `${n} × ${reps}${load}${split}`
}
