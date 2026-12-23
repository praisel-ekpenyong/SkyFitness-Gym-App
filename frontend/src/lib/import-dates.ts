import { isoOf } from './dates.ts'

export type DateOrder = 'day first' | 'month first'
export interface When { d: string, t: number | null }
export interface DateExample { text: string, dayFirst: string, monthFirst: string }
export interface DayReadings { text: string, dayFirst: string | null, monthFirst: string | null }

const CLOCK = String.raw`(?<h>\d{1,2}):(?<min>\d{2})(?::(?<s>\d{2}))?(?:\s*(?<half>[ap])\.?m\b)?`
const NAMED = String.raw`(?<name>[A-Za-z]{3})[a-z]*\.?`
const FORMS = [
  new RegExp(String.raw`^(?<y>\d{4})-(?<m>\d{1,2})-(?<d>\d{1,2})(?:[T ]\s*${CLOCK})?`, 'i'),
  new RegExp(String.raw`^(?<d>\d{1,2})\s+${NAMED}\s+(?<y>\d{4})(?:,?\s+${CLOCK})?`, 'i'),
  new RegExp(String.raw`^${NAMED}\s+(?<d>\d{1,2}),?\s+(?<y>\d{4})(?:,?\s+${CLOCK})?`, 'i'),
  new RegExp(String.raw`^(?<a>\d{1,2})[/.](?<b>\d{1,2})[/.](?<y>\d{4}|\d{2})(?!\d)(?:[, ]+${CLOCK})?`, 'i'),
  new RegExp(String.raw`^(?<a>\d{1,2})-(?<b>\d{1,2})-(?<y>\d{4})(?!\d)(?:[, ]+${CLOCK})?`, 'i'),
]
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

type Parts = Record<string, string | undefined>

const dayKey = (y: number, m: number, d: number): string | null => {
  const date = new Date(y, m - 1, d)
  return date.getMonth() === m - 1 && date.getDate() === d ? isoOf(date) : null
}

function dayOf({ y = '', m, d, name, a, b }: Parts, order: DateOrder): string | null {
  const year = y.length === 2 ? 2000 + Number(y) : Number(y)
  if (a !== undefined) return order === 'day first' ? dayKey(year, Number(b), Number(a)) : dayKey(year, Number(a), Number(b))
  return dayKey(year, name ? MONTHS.indexOf(name.toLowerCase()) + 1 : Number(m), Number(d))
}

function timeOf({ h, min, s = '0', half }: Parts): number | null {
  if (h === undefined) return null
  const hour = Number(h)
  const hours = half && hour <= 12 ? hour % 12 + (half.toLowerCase() === 'p' ? 12 : 0) : hour
  return hours * 3600000 + Number(min) * 60000 + Number(s) * 1000
}

export function parseWhen(s: string, order: DateOrder): When | null {
  const text = s.trim()
  for (const form of FORMS) {
    const parts = form.exec(text)?.groups
    if (!parts || (parts.name && !MONTHS.includes(parts.name.toLowerCase()))) continue
    const d = dayOf(parts, order)
    return d ? { d, t: timeOf(parts) } : null
  }
  return null
}

export const bothWays = (text: string, read: (order: DateOrder) => When | null = order => parseWhen(text, order)): DayReadings =>
  ({ text, dayFirst: read('day first')?.d ?? null, monthFirst: read('month first')?.d ?? null })

function ordersIn(readings: DayReadings[]) {
  const settled = new Set<DateOrder>()
  let example: DateExample | null = null
  for (const { text, dayFirst, monthFirst } of readings) {
    if (dayFirst === monthFirst) continue
    if (!monthFirst) settled.add('day first')
    else if (!dayFirst) settled.add('month first')
    else example ??= { text: text.split(/[, ]/)[0], dayFirst, monthFirst }
  }
  return { settled, example }
}

export function readInOneOrder<T>(imported: DayReadings[], everyDate: string[], readAs: (order: DateOrder) => T) {
  const { settled, example } = ordersIn(imported)
  const mixed = settled.size > 1
  const orders = [...(settled.size ? settled : ordersIn(everyDate.map(date => bothWays(date))).settled)]
  if (mixed || (example && orders.length !== 1)) return { kind: 'dateOrder' as const, mixed, example, readAs }
  return readAs(orders.length === 1 ? orders[0] : 'day first')
}
