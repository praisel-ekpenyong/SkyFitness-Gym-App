import { useState } from 'react'
import type { CSSProperties } from 'react'
import { fmtVol } from '../../lib/format.ts'
import { lineEm } from '../../lib/name-fit.ts'
import { Thumb } from '../../components/Media.tsx'
import { useCatalogue } from '../../store/useCatalogue.ts'
import { LEVELS, STRENGTH_STANDARDS, levelStepOf } from '../../lib/strength-level.ts'
import type { LiftReading, LiftSet } from '../../lib/strength-level.ts'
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

function Detail({ lift, unit }: { lift: LiftReading, unit: Unit }) {
  return <div className="wd"><h2 style={fit(wordOf(lift))}>{wordOf(lift)}</h2><p><b>{lift.name}</b><span>{nextOf(lift, unit)}</span></p></div>
}
const arcAt = (c: number, r: number, a: number) => `${(c + r * Math.sin(a)).toFixed(2)} ${(c - r * Math.cos(a)).toFixed(2)}`
function Ring({ step, size, r, width, gap }: { step: number, size: number, r: number, width: number, gap: number }) {
  const span = (Math.PI * 1.5) / 5
  return <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">{LEVELS.map((n, i) => {
    const a = -Math.PI * 0.75 + i * span + gap / r, b = -Math.PI * 0.75 + (i + 1) * span - gap / r
    return <path key={n} className={'arc' + (i < step ? ' on' : '')} strokeWidth={width} d={`M${arcAt(size / 2, r, a)}A${r} ${r} 0 0 1 ${arcAt(size / 2, r, b)}`} />
  })}</svg>
}
function usePick(lifts: LiftReading[]) {
  const [key, setKey] = useState(closest(lifts).key)
  return { key, setKey, sel: lifts.find(l => l.key === key)! }
}

function PhotoDial({ lifts, unit }: P) {
  const { key, setKey, sel } = usePick(lifts)
  const word = wordOf(sel)
  return <div className="pd">
    <div className={'pd-main' + (sel.trainedLately ? '' : ' off')}>
      <img src={SHOT[sel.key][0]} alt="" style={{ objectPosition: SHOT[sel.key][1] }} />
      <Ring step={stepOf(sel)} size={350} r={163} width={18} gap={3} />
    </div>
    <h2 style={fit(word)}>{word}</h2>
    <p><b>{sel.name}</b><span>{nextOf(sel, unit)}</span></p>
    <div className="pd-row">{lifts.map(l => <button key={l.key} type="button" className={(l.key === key ? 'sel' : '') + (l.trainedLately ? '' : ' off')} onClick={() => setKey(l.key)}>
      <span><img src={SHOT[l.key][0]} alt="" style={{ objectPosition: SHOT[l.key][1] }} /><Ring step={stepOf(l)} size={72} r={33} width={5} gap={1.5} /></span>{l.name}
    </button>)}</div>
  </div>
}

function Dials({ lifts, unit }: P) {
  const { key, setKey, sel } = usePick(lifts)
  return <><div className="dg">{lifts.map(l => <button key={l.key} type="button" className={(l.key === key ? 'sel' : '') + (l.trainedLately ? '' : ' off')} onClick={() => setKey(l.key)}>
    <span><Ring step={stepOf(l)} size={104} r={46} width={11} gap={2} /><b>{stepOf(l) || '–'}</b></span>{l.name}
  </button>)}</div><Detail lift={sel} unit={unit} /></>
}

function Labels({ lifts, sel, radius, onPick }: { lifts: LiftReading[], sel: string, radius: number, onPick: (k: string) => void }) {
  return <>{lifts.map((l, i) => {
    const a = (i * Math.PI * 2) / lifts.length, x = 195 + radius * Math.sin(a), y = 185 - radius * Math.cos(a)
    const anchor = Math.abs(Math.sin(a)) < 0.1 ? 'middle' : Math.sin(a) > 0 ? 'start' : 'end'
    const words = l.name.split(' '), up = words.length > 1 ? -4 : 4
    return <text key={l.key} x={x} y={y + up} textAnchor={anchor} className={(l.key === sel ? 'sel' : '') + (l.trainedLately ? '' : ' off')} onClick={() => onPick(l.key)}>
      {words.map((w, k) => <tspan key={w} x={x} dy={k ? 16 : 0}>{w}</tspan>)}
    </text>
  })}</>
}

function Shape({ lifts, unit }: P) {
  const { key, setKey, sel } = usePick(lifts)
  const point = (i: number, r: number) => { const a = (i * Math.PI * 2) / lifts.length; return [195 + r * Math.sin(a), 185 - r * Math.cos(a)] }
  const line = (r: (i: number) => number) => lifts.map((_, i) => point(i, r(i)).map(n => n.toFixed(1)).join(',')).join(' ')
  const reach = (i: number) => 8 + stepOf(lifts[i]) * 24
  return <><svg className="sh" viewBox="-18 12 426 350">
    {LEVELS.map((n, k) => <polygon key={n} className="web" points={line(() => 8 + (k + 1) * 24)} />)}
    <polygon className="form" points={line(reach)} />
    {lifts.map((l, i) => { const [x, y] = point(i, reach(i)); return <circle key={l.key} cx={x} cy={y} r={l.key === key ? 11 : 5} className={l.key === key ? 'sel' : ''} onClick={() => setKey(l.key)} /> })}
    <Labels lifts={lifts} sel={key} radius={141} onPick={setKey} />
  </svg><Detail lift={sel} unit={unit} /></>
}

const strongest = (lifts: LiftReading[]) => [...lifts].sort((a, b) => stepOf(b) - stepOf(a) || Number(b.trainedLately) - Number(a.trainedLately))

function Story({ lifts, unit }: P) {
  const order = strongest(lifts)
  const [i, setI] = useState(0)
  const l = order[i], [src, pos] = SHOT[l.key]
  return <div className={'st' + (l.trainedLately ? '' : ' off')}>
    <img src={src} alt="" style={{ objectPosition: pos }} />
    <button type="button" className="st-prev" aria-label="Previous lift" onClick={() => setI(Math.max(0, i - 1))} />
    <button type="button" className="st-next" aria-label="Next lift" onClick={() => setI(Math.min(order.length - 1, i + 1))} />
    <div className="st-ticks">{order.map((o, k) => <i key={o.key} className={k === i ? 'on' : ''} />)}</div>
    <h2>{l.name}</h2>
    <strong style={fit(wordOf(l))}>{wordOf(l)}</strong>
    <p>{nextOf(l, unit)}</p>
  </div>
}

function Skyline({ lifts, unit }: P) {
  const { key, setKey, sel } = usePick(lifts)
  return <><div className="sk">{lifts.map(l => <button key={l.key} type="button" aria-label={l.name} className={(l.key === key ? 'sel' : '') + (l.trainedLately ? '' : ' off')} onClick={() => setKey(l.key)}>
    <span>{l.name}</span><span className="fill" style={{ clipPath: `inset(0 0 ${100 - stepOf(l) * 20}% 0)` }}>{l.name}</span>
  </button>)}</div><Detail lift={sel} unit={unit} /></>
}

function BigNames({ lifts, unit }: P) {
  const [open, setOpen] = useState<string | null>(null)
  return <div className="bn">{strongest(lifts).map(l => <button key={l.key} type="button" className={'z' + stepOf(l) + (l.trainedLately ? '' : ' off') + (open === l.key ? ' sel' : '')} onClick={() => setOpen(open === l.key ? null : l.key)}>
    {l.name}{open === l.key && <span>{wordOf(l)}<em>{nextOf(l, unit)}</em></span>}
  </button>)}</div>
}

const setText = (s: LiftSet | null, unit: Unit) => (s ? `${fmtVol(s.weight, unit)} × ${s.r}` : '')
const quietText = (l: LiftReading) => (!l.everTrained ? 'Not trained yet' : !l.trainedLately ? 'Not trained lately' : 'Needs a weigh-in')
function RankRow({ lift, unit }: { lift: LiftReading, unit: Unit }) {
  const catalogue = useCatalogue()
  const art = <Thumb ex={catalogue.get(STRENGTH_STANDARDS.find(s => s.key === lift.key)!.ids[0])} />
  if (!lift.current) return <div className="rk off">{art}<div><b>{lift.name}</b><small>{quietText(lift)}</small></div></div>
  return <div className="rk">{art}
    <div><b>{lift.name}</b><small>{setText(lift.set, unit)}</small><span className="bar"><i style={{ width: `${lift.progress * 100}%` }} /></span></div>
    <div><small>{lift.next?.level ?? 'Elite'}</small><b>{setText(lift.nextSet, unit)}</b></div>
  </div>
}
const inOrder = (lifts: LiftReading[]) => [...lifts].sort((a, b) => Number(!!b.current) - Number(!!a.current) || Number(b.everTrained) - Number(a.everTrained))
function Rows({ lifts, unit }: P) { return <div>{inOrder(lifts).map(l => <RankRow key={l.key} lift={l} unit={unit} />)}</div> }
function RowsByLevel({ lifts, unit }: P) {
  const rated = lifts.filter(l => l.current)
  const groups: [string, LiftReading[]][] = [...LEVELS].reverse().map(n => [n, rated.filter(l => l.current?.level === n)])
  groups.push(['Below Beginner', rated.filter(l => !l.current?.level)], ['Not rated', inOrder(lifts).filter(l => !l.current)])
  return <div>{groups.filter(([, g]) => g.length).map(([n, g]) => <section key={n} className="rk-group"><h2 className="subhead">{n}</h2>{g.map(l => <RankRow key={l.key} lift={l} unit={unit} />)}</section>)}</div>
}

function jumpOf(l: LiftReading, unit: Unit): string {
  if (!l.set || !l.nextSet) return l.current ? 'Top level' : ''
  const reps = l.nextSet.r - l.set.r, load = Math.round((l.nextSet.weight - l.set.weight) * 100) / 100
  return reps > 0 ? `+${reps} ${reps === 1 ? 'rep' : 'reps'}` : `+${fmtVol(load, unit)}`
}
function LevelUp({ lifts, unit }: P) {
  const catalogue = useCatalogue()
  const order = inOrder(lifts).sort((a, b) => Number(!!b.current) - Number(!!a.current) || b.progress - a.progress)
  const [key, setKey] = useState(order[0].key)
  const sel = order.find(l => l.key === key)!
  const art = (l: LiftReading) => <Thumb ex={catalogue.get(STRENGTH_STANDARDS.find(s => s.key === l.key)!.ids[0])} />
  const level = (l: LiftReading) => (l.current ? l.current.level ?? 'Below Beginner' : quietText(l))
  return <div className="lu">
    <div className={'lu-card lu-top' + (sel.current ? '' : ' off')}>
      <i style={{ '--p': sel.progress } as CSSProperties} />{art(sel)}
      <b>{sel.name}</b><small>{[level(sel), setText(sel.set, unit)].filter(Boolean).join(", ")}</small>
      <strong>{jumpOf(sel, unit) || '–'}</strong>
      {sel.nextSet && <p>{setText(sel.nextSet, unit)}<span> for {sel.next?.level}</span></p>}
    </div>
    {order.filter(l => l.key !== key).map(l => <button key={l.key} type="button" className={'lu-card' + (l.current ? '' : ' off')} onClick={() => { setKey(l.key); window.scrollTo(0, 0) }}>
      <i style={{ '--p': l.progress } as CSSProperties} />{art(l)}
      <b>{l.name}</b><small>{level(l)}</small><strong>{jumpOf(l, unit)}</strong>
    </button>)}
  </div>
}

export default function StrengthMock({ v, ...p }: P & { v: string }) {
  return <>{v === 'm' ? <LevelUp {...p} /> : v === 'k' ? <Rows {...p} /> : v === 'l' ? <RowsByLevel {...p} /> : v === 'h' ? <Story {...p} /> : v === 'i' ? <Skyline {...p} /> : v === 'j' ? <BigNames {...p} /> : v === 'd' ? <PhotoDial {...p} /> : v === 'e' ? <Dials {...p} /> : v === 'f' ? <Shape {...p} /> : v === 'a' ? <Tower {...p} /> : v === 'b' ? <Wheel {...p} /> : <Light {...p} />}<Credit /></>
}
