import { useState } from 'react'
import type { CSSProperties } from 'react'
import { fmtVol } from '../../lib/format.ts'
import { lineEm } from '../../lib/name-fit.ts'
import { LEVELS, levelStepOf } from '../../lib/strength-level.ts'
import type { LiftReading } from '../../lib/strength-level.ts'
import type { Unit } from '../../lib/types.ts'
import back from '../../assets/photos/back.webp'
import bench from '../../assets/photos/bench.webp'
import curl from '../../assets/photos/curl.webp'
import deadlift from '../../assets/photos/deadlift.webp'
import legs from '../../assets/photos/legs.webp'
import push from '../../assets/photos/push.webp'
import barbell from '../../assets/photos/barbell.webp'
import shoulders from '../../assets/photos/shoulders.webp'
import squat from '../../assets/photos/squat.webp'

interface P { lifts: LiftReading[], unit: Unit }
const stepOf = (l: LiftReading) => levelStepOf((l.current ?? l.peak)?.level)
const wordOf = (l: LiftReading) => (!l.everTrained ? 'Not trained yet' : (l.current ?? l.peak)?.level ?? 'Below Beginner')
const nextOf = (l: LiftReading, unit: Unit) => (l.next ? `${l.next.level} at ${fmtVol(l.next.weight, unit)}` : l.everTrained && !l.trainedLately ? 'Not trained lately' : '')
const closest = (lifts: LiftReading[]) => [...lifts].filter(l => l.next && l.current).sort((a, b) => b.current!.ratio / b.next!.weight - a.current!.ratio / a.next!.weight)[0] ?? lifts[0]
const fit = (word: string) => ({ '--em': lineEm(word, 1) }) as CSSProperties
const Credit = () => <p className="sm-credit">Approximate. Standards from strengthlevel.com.</p>

function Tower({ lifts, unit }: P) {
  const [open, setOpen] = useState<string | null>(null)
  const top = Math.max(...lifts.map(stepOf))
  const floors = [...LEVELS].reverse()
  const item = (l: LiftReading) => <button key={l.key} type="button" className={'tw-lift' + (l.trainedLately ? '' : ' off')} onClick={() => setOpen(open === l.key ? null : l.key)}>
    {l.name}{open === l.key && <span>{nextOf(l, unit)}</span>}
  </button>
  const rest = lifts.filter(l => stepOf(l) === 0)
  return <div className="tw">
    {floors.map(name => {
      const step = levelStepOf(name)
      const here = lifts.filter(l => stepOf(l) === step)
      return <section key={name} className={here.length ? (step === top ? 'top' : 'has') : ''}>
        <h2 style={fit(name)}>{name}</h2>{here.map(item)}
      </section>
    })}
    {rest.length > 0 && <section className="rest">{rest.map(l => <p key={l.key} className="tw-lift off">{l.name}<span>{wordOf(l)}</span></p>)}</section>}
  </div>
}

const R0 = 46, RING = 20, C = 190
const at = (r: number, a: number) => `${(C + r * Math.sin(a)).toFixed(2)} ${(C - r * Math.cos(a)).toFixed(2)}`
function cell(r1: number, r2: number, mid: number, half: number, gap: number) {
  const [a1, b1, a2, b2] = [mid - half + gap / r1, mid + half - gap / r1, mid - half + gap / r2, mid + half - gap / r2]
  return `M${at(r1, a1)}A${r1} ${r1} 0 0 1 ${at(r1, b1)}L${at(r2, b2)}A${r2} ${r2} 0 0 0 ${at(r2, a2)}Z`
}
function Wheel({ lifts, unit }: P) {
  const [key, setKey] = useState(closest(lifts).key)
  const sel = lifts.find(l => l.key === key)!
  const slice = (Math.PI * 2) / lifts.length
  return <div className="wh">
    <svg viewBox="0 0 380 380">
      {lifts.map((l, i) => {
        const mid = i * slice, step = stepOf(l), low = Math.cos(mid) < -0.2
        const r = low ? 171 : 160
        const [a, b] = low ? [mid + slice / 2, mid - slice / 2] : [mid - slice / 2, mid + slice / 2]
        return <g key={l.key} className={(l.key === key ? 'sel' : '') + (l.trainedLately ? '' : ' off')} onClick={() => setKey(l.key)}>
          {LEVELS.map((n, k) => <path key={n} d={cell(R0 + k * RING + 1.5, R0 + (k + 1) * RING - 1.5, mid, slice / 2, 2)} className={k < step ? 'on' : ''} />)}
          <path id={'wl' + i} d={`M${at(r, a)}A${r} ${r} 0 0 ${low ? 0 : 1} ${at(r, b)}`} className="none" />
          <text><textPath href={'#wl' + i} startOffset="50%">{l.name}</textPath></text>
        </g>
      })}
      <text x={C} y={C + 14} className="mid">{stepOf(sel) || '–'}</text>
    </svg>
    <h2 style={fit(wordOf(sel))}>{wordOf(sel)}</h2>
    <p><b>{sel.name}</b><span>{nextOf(sel, unit)}</span></p>
  </div>
}

const SHOT: Record<string, [string, string]> = {
  squat: [squat, '50% 42%'], bench: [bench, '50% 40%'], deadlift: [deadlift, '50% 48%'], press: [shoulders, '50% 34%'], row: [back, '50% 26%'],
  frontSquat: [barbell, '50% 36%'], inclineBench: [push, '50% 30%'], romanianDeadlift: [legs, '50% 45%'], curl: [curl, '50% 32%'],
}
function Light({ lifts, unit }: P) {
  const [open, setOpen] = useState<string | null>(null)
  return <div className="lt">{lifts.map(l => {
    const step = stepOf(l), [src, pos] = SHOT[l.key]
    const cut = `inset(0 ${100 - step * 20}% 0 0)`
    return <button key={l.key} type="button" className={l.trainedLately ? '' : 'off'} onClick={() => setOpen(open === l.key ? null : l.key)}>
      <img src={src} alt="" style={{ objectPosition: pos }} />
      <img src={src} alt="" className="lit" style={{ objectPosition: pos, clipPath: cut }} />
      {step > 0 && <i style={{ left: `calc(${step * 20}% - 4px)` }} />}
      <strong>{l.name}</strong><span>{open === l.key ? nextOf(l, unit) : wordOf(l)}</span>
    </button>
  })}</div>
}

export default function StrengthMock({ v, ...p }: P & { v: string }) {
  return <>{v === 'a' ? <Tower {...p} /> : v === 'b' ? <Wheel {...p} /> : <Light {...p} />}<Credit /></>
}
