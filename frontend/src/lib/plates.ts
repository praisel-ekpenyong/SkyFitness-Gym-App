import { t, dateLocale } from './i18n.ts'

import type { Unit } from './types.ts'

export const BAR_WEIGHT = { kg: 20, lb: 45 }

const PLATES = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  lb: [45, 35, 25, 10, 5, 2.5],
}

const TONES: Record<Unit, Record<number, string>> = {
  kg: { 25: 'red', 20: 'blue', 15: 'yellow', 10: 'green', 5: 'white', 2.5: 'red' },
  lb: { 45: 'blue', 35: 'yellow', 25: 'green', 10: 'white', 5: 'red' },
}

type PlateSize = 'big' | 'mid' | 'small' | 'tiny' | 'change'

const SIZES: Record<Unit, Record<number, PlateSize>> = {
  kg: { 25: 'big', 20: 'big', 15: 'mid', 10: 'small', 5: 'tiny', 2.5: 'change', 1.25: 'change' },
  lb: { 45: 'big', 35: 'mid', 25: 'small', 10: 'tiny', 5: 'change', 2.5: 'change' },
}

const unitOf = (unit: string): Unit => (unit === 'lb' ? 'lb' : 'kg')
const clean = (n: number) => Math.round(n * 1000) / 1000
const exact = (n: number) => n.toLocaleString(dateLocale())

export function platesFor(total: number, unit: Unit | string = 'kg'): { bar: number; perSide: number[]; remainder: number; belowBar: boolean } {
  const key = unitOf(unit)
  const bar = BAR_WEIGHT[key]
  if (!(total >= bar)) return { bar, perSide: [], remainder: 0, belowBar: true }
  let left = clean((total - bar) / 2)
  const perSide: number[] = []
  for (const plate of PLATES[key]) {
    while (left >= plate) {
      perSide.push(plate)
      left = clean(left - plate)
    }
  }
  return { bar, perSide, remainder: clean(left * 2), belowBar: false }
}

export const plateTone = (plate: number, unit: Unit | string = 'kg'): string => TONES[unitOf(unit)][plate] || 'steel'

export const plateSize = (plate: number, unit: Unit | string = 'kg'): PlateSize => SIZES[unitOf(unit)][plate] || 'change'

export function plateCaption(load: { bar: number; perSide: number[]; remainder: number; belowBar: boolean }, unit: Unit | string = 'kg'): string {
  const bar = exact(load.bar) + ' ' + unit
  if (load.belowBar) return t('Lighter than a {0} bar', bar)
  const left = load.remainder > 0 ? ' · ' + t('{0} not on the bar', exact(load.remainder) + ' ' + unit) : ''
  if (!load.perSide.length) return t('Empty {0} bar', bar) + left
  return t('{0} bar + {1} per side', bar, load.perSide.map(exact).join(' + ')) + left
}
