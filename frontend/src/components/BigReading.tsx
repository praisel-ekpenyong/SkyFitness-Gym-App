import type { CSSProperties, ReactNode } from 'react'
import { fmtLoad, countUnit } from '../lib/format.ts'
import { lineEm } from '../lib/name-fit.ts'

interface BigReadingProps { value: number | null, unit: string, children: ReactNode }

export function BigReading({ value, unit, children }: BigReadingProps) {
  const text = fmtLoad(value ?? 0)
  const fit: CSSProperties & Record<'--em', number> = { '--em': lineEm(text) }
  return <div className="lift-head">
    {children}
    {value != null && <div className="lift-num" style={fit}><b>{text}</b><i>{countUnit(value, unit)}</i></div>}
  </div>
}
