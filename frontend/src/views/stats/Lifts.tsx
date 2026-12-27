import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, Dispatch, ReactNode, SetStateAction } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useUI } from '../../store/useUI.ts'
import { useCatalogue } from '../../store/useCatalogue.ts'
import { fmtDate, sinceMonth, todayISO } from '../../lib/dates.ts'
import { barWidth, fmtLoad, fmtNum, fmtSigned, fmtVol, sentenceCase, setCount, countUnit } from '../../lib/format.ts'
import { t } from '../../lib/i18n.ts'
import { lineEm } from '../../lib/name-fit.ts'
import { sameSets, setLabel } from '../../lib/set-label.ts'
import { selectExerciseStats } from '../../lib/stats-selectors.ts'
import { exerciseHeadline, exerciseMetrics, streakUnit, topSetPoints } from '../../lib/stats.ts'
import { LEVELS, STRENGTH_REASON } from '../../lib/strength-level.ts'
import { round2 } from '../../lib/units.ts'
import { weighInSheet } from '../../sheets/bodyweight.tsx'
import { choiceSheet } from '../../sheets/choice.tsx'
import { calendarSheet, recapSheet, workoutDetailSheet } from '../../sheets/history.tsx'
import { sexSheet } from '../../sheets/profile.tsx'
import { BigReading } from '../../components/BigReading.tsx'
import Heatmap from '../../components/Heatmap.tsx'
import Icon from '../../components/Icon.tsx'
import LineChart from '../../components/LineChart.tsx'
import { Thumb } from '../../components/Media.tsx'
import { Heading } from '../../components/PageTabs.tsx'
import Photo from '../../components/Photo.tsx'
import { ExerciseStrengthLine, strengthWordsOf } from '../../components/StrengthLine.tsx'
import { Button, Segmented } from '../../components/ui.tsx'
import type { ExerciseMetric, ExerciseStats } from '../../lib/stats.ts'
import type { selectStatsOverview } from '../../lib/stats-selectors.ts'
import type { LiftReading, LiftSet } from '../../lib/strength-level.ts'
import type { Profile, Unit } from '../../lib/types.ts'

type Overview = ReturnType<typeof selectStatsOverview>
type Part = 'lifts' | 'strength' | 'effort' | 'training'
const PARTS: Record<Part, string> = { lifts: 'Other lifts', strength: 'Strength levels', effort: 'Effort', training: 'Your training' }
const isPart = (key: string | null): key is Part => !!key && key in PARTS
const NAME_LINES = 5
const ARROW_ROOM = 'W'

const gainOf = (points: { y: number }[]) => (points.length > 1 ? round2((points.at(-1)?.y ?? 0) - points[0].y) : 0)

function metricPoints(exercise: ExerciseStats, metric: ExerciseMetric, overview: Overview, unit: Unit) {
  if (metric === 'effort') return { points: exercise.effort?.points ?? [], unit: overview.scaleName }
  if (metric === 'e1rm') return { points: exercise.e1rmPoints, unit }
  return { points: topSetPoints(exercise.points, overview.scaleName), unit: exercise.unit }
}

const liftNote = (gain: number, unit: string) => [gain ? fmtSigned(gain, fmtLoad) : '', countUnit(gain, unit)].filter(Boolean).join(' ')

interface GainLineProps { points: { y: number, date: string }[], unit: string, good: boolean }

function GainLine({ points, unit, good }: GainLineProps) {
  if (points.length < 2) return <span>{t('First time logged')}</span>
  const gain = gainOf(points)
  if (!gain) return <span>{t('No change {0}', sinceMonth(points[0].date))}</span>
  return <span><span className={good && gain > 0 ? 'neon semi' : 'semi'}>{fmtSigned(gain, fmtLoad)} {countUnit(gain, unit)}</span> {sinceMonth(points[0].date)}</span>
}

interface LiftPageProps { S: Profile, exercise: ExerciseStats, overview: Overview, onPick: (id: string) => void }

function LiftPage({ S, exercise, overview, onPick }: LiftPageProps) {
  const [chosen, setChosen] = useState<ExerciseMetric>('top')
  const { metric, options } = exerciseMetrics(exercise, chosen)
  const { scale, scaleName, exerciseIndex } = overview
  const { points, unit } = metricPoints(exercise, metric, overview, S.unit)
  const fit: CSSProperties & Record<'--em', number> = { '--em': lineEm(exercise.name + ARROW_ROOM, NAME_LINES) }
  const lastWord = exercise.name.lastIndexOf(' ') + 1
  const [start, end] = [exercise.name.slice(0, lastWord), exercise.name.slice(lastWord)]
  const pickLift = () => choiceSheet(t('Lifts'), exerciseIndex.map(ex => ({ value: ex.id, label: sentenceCase(ex.name), note: ex.current ? fmtVol(ex.current, ex.unit) : undefined })), exercise.id, onPick)
  return <>
    <Photo name="proud" crop="lifts" />
    <BigReading value={points.at(-1)?.y ?? null} unit={unit}>
      <h1><button type="button" className="lift-name narrow" style={fit} aria-haspopup="dialog" onClick={pickLift}>{start}<span className="lift-end">{end}<Icon name="chevronDown" /></span></button></h1>
    </BigReading>
    <div className="pair lift-line">
      <GainLine points={points} unit={unit} good={metric !== 'effort'} />
      {options.length > 1 && <button type="button" className="linekey grey" aria-haspopup="dialog" onClick={() => choiceSheet(t('Show'), options, metric, setChosen)}>{options.find(o => o.value === metric)?.label}<Icon name="chevronDown" /></button>}
    </div>
    <LineChart points={points} h={148} unit={unit} invert={metric === 'effort' && scale === 'rir'} />
    <LiftHistory S={S} exercise={exercise} metric={metric} scaleName={scaleName} strengthBlocked={!!overview.strengthLevels.reason} />
  </>
}

function OtherLifts({ S, exercise, overview, onPick }: LiftPageProps) {
  const others = useMemo(() => overview.exerciseIndex.filter(ex => ex.id !== exercise.id)
    .map(ex => ({ ...ex, gain: gainOf(selectExerciseStats(S, ex.id, { now: exercise.now })?.points ?? []) })), [overview.exerciseIndex, exercise.id, exercise.now, S])
  return <div className="lines">
    {others.map(ex => <button key={ex.id} type="button" className="line" onClick={() => onPick(ex.id)}>
      <span className="nm">{sentenceCase(ex.name)}</span>{(ex.gain !== 0 || ex.unit !== S.unit) && <span className="sm">{liftNote(ex.gain, ex.unit === S.unit ? '' : ex.unit)}</span>}<span className="amt">{fmtLoad(ex.current)}</span>
    </button>)}
  </div>
}

interface LoggedSetsProps { exercise: ExerciseStats, point: ExerciseStats['recent'][number], unit: Unit }

function LoggedSets({ exercise, point, unit }: LoggedSetsProps) {
  const catalogue = useCatalogue()
  const same = sameSets(exercise.id, point.sets, catalogue, unit, point.targets[0])
  if (!same) return joinSets(point.sets.map((s, k) => setLabel(exercise.id, s, catalogue, point.targets[k])), point.record)
  return <>{same.load && <><span className={point.record == null ? undefined : 'neon semi'}>{same.load}</span>, </>}{same.count}</>
}

function joinSets(labels: string[], record: number | null) {
  if (record == null) return labels.join(', ')
  const before = labels.slice(0, record)
  const after = labels.slice(record + 1)
  return <>{before.join(', ')}{before.length > 0 && ', '}<span className="neon semi">{labels[record]}</span>{after.length > 0 && ', '}{after.join(', ')}</>
}

interface LiftHistoryProps { S: Profile, exercise: ExerciseStats, metric: ExerciseMetric, scaleName: string, strengthBlocked: boolean }

function LiftHistory({ S, exercise, metric, scaleName, strengthBlocked }: LiftHistoryProps) {
  const headline = exerciseHeadline(exercise, metric, S.unit)
  const best = exercise.e1rmBest
  const notes = [
    headline?.value ? t('{0} {1}.', headline.label, fmtVol(headline.value, headline.unit)) : '',
    metric === 'e1rm' && best ? t('Best estimate from {0} on {1}. This is an estimate, not a tested max.', fmtLoad(best.weight) + ' ' + S.unit + ' × ' + best.r, fmtDate(best.date, true)) : '',
    metric === 'effort' ? t('Average effort per workout.') : '',
    metric === 'top' && exercise.effort?.hasCurve ? t('A fuller dot means a harder set.') : '',
  ].filter(Boolean)
  return <section>
    <h2 className="subhead">{t('Last workouts')}</h2>
    <div className="lines">
      {exercise.recent.map(p => <button key={p.t} type="button" className="line" onClick={() => workoutDetailSheet(p.workout)}>
        <span className="day">{fmtDate(p.date)}</span>
        <span className="nm"><LoggedSets exercise={exercise} point={p} unit={S.unit} /></span>
      </button>)}
    </div>
    {notes.length > 0 && <p className="para">{notes.join(' ')}</p>}
    {exercise.strength && !strengthBlocked && <ExerciseStrengthLine reading={exercise.strength} unit={S.unit} />}
  </section>
}

const UP_NEXT = 3
const closeness = (lift: LiftReading) => (lift.climb?.nextSet ? lift.climb.progress : -1)
const isRated = (lift: LiftReading) => !!lift.climb
const levelNow = (lift: LiftReading) => lift.current?.level ?? 'Below Beginner'

function byLevel(lifts: LiftReading[]) {
  const rated = lifts.filter(isRated)
  return [
    ...['Below Beginner', ...LEVELS].toReversed().map(level => ({ name: level, lifts: rated.filter(lift => levelNow(lift) === level) })),
    { name: 'Not rated', lifts: lifts.filter(lift => !isRated(lift)) },
  ].filter(group => group.lifts.length > 0)
}

interface StrengthLiftProps { lift: LiftReading, unit: Unit }

function StrengthLift({ lift, unit }: StrengthLiftProps) {
  const art = <Thumb ex={useCatalogue().get(lift.exId)} />
  const { climb, next } = lift
  if (!climb) {
    const w = strengthWordsOf(lift, unit)
    const note = [w.untrained ?? w.lapsed ?? w.needsWeighIn, w.peak].filter(Boolean).join(', ')
    return <article className="climb off" aria-label={t(lift.name)}>{art}<div><b>{t(lift.name)}</b><small>{sentenceCase(note)}</small></div></article>
  }
  const setText = (set: LiftSet) => t('{0} × {1}', fmtVol(set.weight, unit), set.r)
  return <article className="climb" aria-label={t(lift.name)}>{art}<div>
    <b>{t(lift.name)}</b>
    <span className="climb-bar" aria-hidden="true"><i style={{ width: barWidth(climb.progress, 1) }} /></span>
    <div className="climb-ends">
      <span>{t(levelNow(lift))}<small>{setText(climb.set)}</small></span>
      {next && climb.nextSet && <span><span className="sr-only">{t('Next')} </span>{t(next.level)}<small>{setText(climb.nextSet)}</small></span>}
    </div>
  </div></article>
}

function StrengthLifts({ lifts, unit }: { lifts: LiftReading[], unit: Unit }) {
  const [all, setAll] = useState(false)
  const rated = lifts.filter(isRated)
  const upNext = [{ name: 'Up next', lifts: rated.toSorted((a, b) => closeness(b) - closeness(a)).slice(0, UP_NEXT) }]
  const groups = all || !rated.length ? byLevel(lifts) : upNext
  return <>
    {groups.map(group => <section key={group.name}>
      <h2 className="subhead">{t(group.name)}</h2>
      {group.lifts.map(lift => <StrengthLift key={lift.key} lift={lift} unit={unit} />)}
    </section>)}
    {rated.length > 0 && <Button className="tall list-head" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('Show less') : t('Show more')}</Button>}
  </>
}

interface StrengthLevelsProps { unit: Unit, reading: Overview['strengthLevels'] }

function StrengthLevels({ unit, reading }: StrengthLevelsProps) {
  return <>
    {reading.reason === STRENGTH_REASON.sex && <div className="pair ask-row"><p className="para">{t('Set your sex to see strength levels.')}</p>
      <button type="button" className="linekey semi" onClick={sexSheet}>{t('Set sex')}<Icon name="chevronRight" /></button></div>}
    {reading.reason === STRENGTH_REASON.weighIn && <div className="pair ask-row"><p className="para">{t('Log a weigh-in to see strength levels.')}</p>
      <button type="button" className="linekey semi" onClick={() => weighInSheet()}>{t('Log weight')}<Icon name="chevronRight" /></button></div>}
    {!reading.reason && <StrengthLifts lifts={reading.lifts} unit={unit} />}
    {!reading.reason && <p className="climb-credit">{t('Approximate. Standards from strengthlevel.com.')}</p>}
  </>
}

interface EffortWindow { effortWin: number, setEffortWin: Dispatch<SetStateAction<number>> }
interface EffortProps extends EffortWindow { overview: Overview }

function Effort({ overview, effortWin, setEffortWin }: EffortProps) {
  const { scale, scaleName: hd, effort: sum } = overview
  const points = sum ? sum.weeks.map(w => ({ ...w, note: setCount(w.sets) })) : []
  const binLabel = (b: NonNullable<Overview['effort']>['histogram'][number]) => (b.tail ? (scale === 'rpe' ? '≤ ' + fmtNum(b.value) : fmtNum(b.value) + '+') : fmtNum(b.value))
  return <>
    <Segmented className="seg-range" label={t('Time window')} value={effortWin} onChange={setEffortWin}
      options={[{ value: 30, label: '30d' }, { value: 90, label: '90d' }, { value: 365, label: '1Y' }, { value: 0, label: t('All') }]} />
    {sum == null ? <p className="para">{t('No rated sets in this period.')}</p> : <>
      <div className="lines">
        <div className="line"><span className="nm">{t('average effort')}</span><span className="sm">{hd}</span><span className="amt">{sum.avg == null ? '—' : fmtNum(sum.avg)}</span></div>
        <div className="line"><span className="nm">{t('at {0} {1} or harder', hd, fmtNum(sum.hardThreshold))}</span><span className="amt">{sum.hardPct == null ? '—' : Math.round(sum.hardPct * 100) + '%'}</span></div>
      </div>
      <p className="para">{t('{0} of {1} work sets rated', fmtNum(sum.rated), fmtNum(sum.done))}</p>
      {!overview.effortEnabled && <p className="para">{t('Effort per set is off. Turn it on in Settings to keep rating.')}</p>}
      {points.length > 1 && <LineChart points={points} h={148} unit={hd} invert={scale === 'rir'} />}
      <div className="lines list-head">
        {sum.histogram.map(b => <div key={b.rir} className="line"><span className="day">{hd} {binLabel(b)}</span>
          <span className="meter"><i className={b.hard ? '' : 'quiet'} style={{ width: b.width + '%' }} /></span>
          <span className="sm">{b.n ? t('{0} ({1}%)', fmtNum(b.n), b.percent) : '—'}</span></div>)}
      </div>
      <p className="para">{t('Aim for most sets close to failure, but not at it.')}</p>
    </>}
  </>
}

interface TrainingProps { S: Profile, overview: Overview }

function Training({ S, overview }: TrainingProps) {
  const nav = useNavigate()
  const { total, month, weeks12, streak } = overview.counts
  const row = (label: string, note: string, value: number, open: () => void) => <button type="button" className="line" onClick={open}>
    <span className="nm">{label}</span><span className="sm">{note}</span><span className="amt">{fmtNum(value)}</span>
  </button>
  return <>
    <Heatmap S={S} caption={t('Last 12 months')} onDay={iso => {
      const ws = overview.workouts.forDay(iso)
      if (ws.length === 1) workoutDetailSheet(ws[0]); else if (ws.length) calendarSheet(iso)
    }} />
    <div className="lines">
      {row(t('Workouts'), t('in total'), total, () => { void nav('/history') })}
      {row(t('This month'), t('trained days'), month, () => recapSheet(todayISO()))}
      {row(t('Weeks trained'), t('of the last 12'), weeks12, () => calendarSheet())}
      {row(t('Streak now'), streakUnit(streak.current), streak.current, () => calendarSheet())}
      {row(t('Best streak'), streakUnit(streak.best), streak.best, () => calendarSheet())}
    </div>
  </>
}

function useOpenPart() {
  const nav = useNavigate()
  const state: unknown = useLocation().state
  const [params, setParams] = useSearchParams()
  const asked = params.get('show')
  const part = isPart(asked) ? asked : null
  const from = useRef(0)
  useEffect(() => { window.scrollTo(0, part ? 0 : from.current) }, [part])
  const opened = !!state && typeof state === 'object' && 'fromList' in state
  const open = (next: Part) => { from.current = window.scrollY; setParams({ show: next }, { state: { fromList: true } }) }
  const close = () => { if (opened) void nav(-1); else setParams({}, { replace: true }) }
  const closeToTop = () => { from.current = 0; close() }
  return { part, open, close, closeToTop }
}

interface MoreRowsProps { overview: Overview, others: number, onOpen: (part: Part) => void }

function MoreRows({ overview, others, onOpen }: MoreRowsProps) {
  const { strengthLevels, effort, scaleName, counts } = overview
  const row = (part: Part, note: string, value: ReactNode) => <button type="button" className="line" onClick={() => onOpen(part)}>
    <span className="nm">{t(PARTS[part])}</span><span className="sm">{note}</span>{value != null && <span className="amt">{value}</span>}<Icon name="chevronRight" />
  </button>
  const rated = strengthLevels.lifts.filter(lift => lift.current?.level).length
  const ask = strengthLevels.reason === STRENGTH_REASON.sex ? t('Set your sex') : t('Log a weigh-in')
  return <section>
    <h2 className="subhead">{t('All training')}</h2>
    <div className="lines roomy">
      {others > 0 && row('lifts', '', fmtNum(others))}
      {strengthLevels.reason ? row('strength', ask, null) : row('strength', t('lifts rated'), fmtNum(rated))}
      {overview.hasEffort && row('effort', t('average {0}', scaleName), effort?.avg == null ? '—' : fmtNum(effort.avg))}
      {row('training', t('{0} in a row', streakUnit(counts.streak.current)), fmtNum(counts.streak.current))}
    </div>
  </section>
}

interface LiftsProps extends EffortWindow, TrainingProps { now: number }

export default function Lifts({ S, overview, now, effortWin, setEffortWin }: LiftsProps) {
  const exId = useUI(s => s.lift)
  const index = overview.exerciseIndex
  const current = index.some(ex => ex.id === exId) ? exId : index[0]?.id ?? null
  const exercise = useMemo(() => (current ? selectExerciseStats(S, current, { now }) : null), [S, current, now])
  const { part, open, close, closeToTop } = useOpenPart()
  const pick = (id: string) => useUI.setState({ lift: id })
  if (part) return <section aria-label={t(PARTS[part])}>
    <div className="muscle-head part-head">
      <Heading>{t(PARTS[part])}</Heading>
      <button type="button" className="iconbtn bare" aria-label={t('Close')} onClick={close}><Icon name="xmark" /></button>
    </div>
    {part === 'lifts' && exercise && <OtherLifts S={S} exercise={exercise} overview={overview} onPick={id => { pick(id); closeToTop() }} />}
    {part === 'strength' && <StrengthLevels unit={S.unit} reading={overview.strengthLevels} />}
    {part === 'effort' && <Effort overview={overview} effortWin={effortWin} setEffortWin={setEffortWin} />}
    {part === 'training' && <Training S={S} overview={overview} />}
  </section>
  return <>
    {exercise ? <LiftPage S={S} exercise={exercise} overview={overview} onPick={pick} /> : <>
      <Photo name="proud" crop="lifts" />
      <BigReading value={null} unit={S.unit}><h1 className="lift-name">{t('No lifts yet')}</h1></BigReading>
      <p className="lift-line">{t('Finish your first workout to see progress curves here.')}</p>
    </>}
    <MoreRows overview={overview} others={index.length - (exercise ? 1 : 0)} onOpen={open} />
  </>
}
