const DOT_GROUPED = /^[+-]?\d*[1-9]\d*(\.\d{3})+(?=,\d)/
const COMMA_GROUPED = /^[+-]?\d*[1-9]\d*(,\d{3})+(?=\.\d)/
const THOUSANDS = /^[+-]?\d*[1-9]\d*(,\d{3})+(?![\d,])/
const LONE_GROUP = /^[+-]?\d*[1-9]\d*,\d{3}(?![\d,]|\.\d)/

export const SET_WEIGHT_CEILING = 2000

const without = (mark: string) => (digits: string): string => digits.replaceAll(mark, '')

export const decimalText = (text: string): string => text
  .replace(DOT_GROUPED, without('.'))
  .replace(COMMA_GROUPED, without(','))
  .replace(',', '.')

export function amountText(text: string, ceiling: number = Infinity): string {
  const lone = LONE_GROUP.exec(text)?.[0]
  const tooHeavy = lone !== undefined && Math.abs(Number(lone.replace(',', ''))) > ceiling
  return decimalText(DOT_GROUPED.test(text) || tooHeavy ? text : text.replace(THOUSANDS, without(',')))
}
