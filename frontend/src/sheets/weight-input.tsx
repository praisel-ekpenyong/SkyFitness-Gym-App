import { useRef, useState } from 'react'
import type { RefObject } from 'react'
import { HoldButton } from '../components/HoldButton.tsx'
import { FieldError, NumberField } from '../components/ui.tsx'
import { fmtNum, fmtSigned } from '../lib/format.ts'
import { t } from '../lib/i18n.ts'
import { round1 } from '../lib/units.ts'
import type { Unit } from '../lib/types.ts'

const W_LO = 1
const W_STEP = 0.1
const wHi = (unit: Unit) => (unit === 'lb' ? 660 : 300)
export const clampW = (x: number | null, unit: Unit) => Math.max(W_LO, Math.min(wHi(unit), round1(x || 0)))

export function useWeightCheck(value: number | null) {
  const box = useRef<HTMLInputElement>(null)
  const [refused, setRefused] = useState(false)
  const valid = !!round1(value || 0)
  const check = () => {
    if (!valid) { setRefused(true); box.current?.focus() }
    return valid
  }
  return { box, invalid: refused && !valid, check }
}

interface WeightInputProps { value: number | null, setValue: (value: number | null) => void, unit: Unit, label: string, box: RefObject<HTMLInputElement | null>, invalid: boolean }

export function WeightInput({ value, setValue, unit, label, box, invalid }: WeightInputProps) {
  const by = (dir: number) => setValue(clampW((value ?? 0) + dir * W_STEP, unit))
  return <>
    <div className="bwstep">
      <HoldButton className="bw-pm" disabled={!value} onStep={() => by(-1)} aria-label={t('Decrease by {0} {1}', fmtNum(W_STEP), unit)}>
        {fmtSigned(-W_STEP)}
      </HoldButton>
      <label className="bw-read">
        <NumberField nullable ref={box} aria-invalid={invalid} aria-describedby="weight-error" className="bw-num" placeholder={t('—')} value={value ?? ''} onChange={setValue} onBlur={() => { if (value) setValue(clampW(value, unit)) }} aria-label={t('{0} ({1})', label, unit)} />
        <span className="u">{unit}</span>
      </label>
      <HoldButton className="bw-pm" disabled={!value} onStep={() => by(1)} aria-label={t('Increase by {0} {1}', fmtNum(W_STEP), unit)}>
        {fmtSigned(W_STEP)}
      </HoldButton>
    </div>
    <FieldError id="weight-error">{invalid && t('Enter a valid weight')}</FieldError>
  </>
}
