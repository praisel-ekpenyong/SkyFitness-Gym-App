import { Fragment, useEffect, useId, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { selectStatsOverview, selectExerciseStats } from '../lib/stats-selectors.ts'
import { barWidth, fmtNum, fmtSigned, fmtVol } from '../lib/format.ts'
import { fmtDate, todayISO } from '../lib/dates.ts'
import { setLabel } from '../lib/set-label.ts'
import { catalogueOfProfile } from '../lib/catalogue.ts'
import { t } from '../lib/i18n.ts'
import { goalDeltaColor } from '../components/goal-delta-color.js'
import { deltaTowardGoal } from '../lib/bodyweight.ts'
import { weighInSheet, goalSheet } from '../sheets/bodyweight.jsx'
import { calendarSheet, recapSheet, workoutDetailSheet, WorkoutRow, workoutRowData } from '../sheets/history.jsx'
import { volumeRangesSheet } from '../sheets/volume.jsx'
import LineChart from '../components/LineChart.jsx'
import { ExerciseStrengthLine, strengthWordsOf } from '../components/StrengthLine.jsx'
import Heatmap from '../components/Heatmap.jsx'
import Icon from '../components/Icon.jsx'
import BodyMap, { BodyMapLegend } from '../components/BodyMap.jsx'
import { muscleName } from '../lib/muscles.ts'
import { FATIGUE_LEVELS, STRENGTH_FLOOR, STRENGTH_LEVELS } from '../lib/recovery.ts'
import { trainingStyleOf, trainingStyleName } from '../lib/volume-ranges.ts'
import { LEVELS, STRENGTH_REASON, levelStepOf } from '../lib/strength-level.ts'
import { Button, Segmented, SelectRow } from '../components/ui.jsx'

/** @typedef {ReturnType<typeof selectStatsOverview>} StatsOverview */
/** @typedef {import('../lib/types.ts').Unit} Unit */
/** @typedef {{ body: string, styleName: string, volume: StatsOverview['weeklyVolume'], sel: string | null, setSel: Function, toggleSel: Function }} WeeklyVolumeProps */
/** @typedef {{ body: string, unit: Unit, styleName: string, overview: StatsOverview, win: number, setWin: Function, setHard: Function }} MuscleBalanceProps */
/** @typedef {{ unit: Unit, overview: StatsOverview }} StrengthLevelsCardProps */

function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 60000)
    return () => clearInterval(iv)
  }, [])
  return now
}

function FatigueLegend() {
  return <div className="hm-legend hm-fatigue" aria-label={t('Fatigue')}>
    <span>{t('Fatigued')}</span><div className="hm-c l4" />
    <span>{t('Recovering')}</span><div className="hm-c l2" />
    <span>{t('Ready')}</span><div className="hm-c l0" />
  </div>
}

function StrengthLegend() {
  return <div className="hm-legend hm-strength" aria-label={t('Strength')}>
    <span>1 <span className="dim">{t('full')}</span></span><div className="hm-c l4" /><div className="hm-c l3" /><div className="hm-c l2" />
    <div className="hm-c l1" /><div className="hm-c l0" /><span>{fmtNum(STRENGTH_FLOOR)} <span className="dim">{t('floor')}</span></span>
  </div>
}

const VOLUME_VERDICTS = {
  below: { level: 1, label: 'Room for more', legend: 'Room for more' },
  in: { level: 3, label: 'In range', legend: 'In range' },
  above: { level: 4, label: 'More than your style aims for', legend: 'Above range' },
}
const VOLUME_LEVELS = Object.values(VOLUME_VERDICTS).map(({ level }) => ({ at: level, level }))

function VolumeLegend() {
  return <div className="hm-legend" aria-label={t('Weekly volume')}>
    {Object.entries(VOLUME_VERDICTS).map(([verdict, { level, legend }]) =>
      <Fragment key={verdict}><span>{t(legend)}</span><div className={'hm-c l' + level} /></Fragment>)}
  </div>
}

const volumeVerdictLabel = verdict => t(VOLUME_VERDICTS[verdict]?.label || 'No volume range')

/** @param {WeeklyVolumeProps} props */
function WeeklyVolume({ body, styleName, volume, sel, setSel, toggleSel }) {
  const { muscles, scale } = volume
  const slugs = Object.keys(muscles)
  const ranged = slugs.filter(slug => muscles[slug].range)
  const countOnly = slugs.filter(slug => !muscles[slug].range)
  const levels = Object.fromEntries(slugs.map(slug => [slug, VOLUME_VERDICTS[muscles[slug].verdict]?.level || 0]))
  const setsText = slug => t('{0} sets', fmtNum(muscles[slug].done))
  const readingText = slug => {
    const { done, projected, planned, range } = muscles[slug]
    const parts = [t('{0} done', fmtNum(done))]
    if (projected != null) parts.push(t('{0} planned', fmtNum(planned)))
    if (range) parts.push(t('{0} to {1}', range[0], range[1]))
    return parts.join(', ')
  }
  const row = slug => <div key={slug} className="mrow">
    <div className="grow">
      <div className="nm">{muscleName(slug)}{muscles[slug].edited && <> <span className="tag">{t('edited')}</span></>}</div>
      <div className="smd-sub muted small">{readingText(slug)}</div>
    </div>
    <span className="bar split"><i style={{ width: barWidth(muscles[slug].done, scale) }} /><i className="quiet" style={{ width: barWidth(muscles[slug].planned, scale) }} /></span>
  </div>
  return <>
    <div className="card-head">
      <h2>{t('{0} training style', styleName)}</h2>
      <Button size="sm" icon="pencil" onClick={volumeRangesSheet}>{t('Edit ranges')}</Button>
    </div>
    <BodyMap className="tappable" load={levels} thresholds={VOLUME_LEVELS} body={body} selected={sel} onMuscle={toggleSel}
      getA11yLabel={slug => t('{0}, {1}', muscleName(slug), t('{0}, {1}', setsText(slug), volumeVerdictLabel(muscles[slug].verdict)))} />
    <VolumeLegend />
    <div className="muted small note">{t('Effective sets this week against each muscle\'s volume range.')}</div>
    {sel && <div className="muscle-inspector" role="status" aria-live="polite">
      <div className="muscle-inspector-info">
        <div className="muscle-inspector-name"><b>{muscleName(sel)}</b></div>
        <div className="muscle-inspector-val">{t('{0} · {1}', readingText(sel), volumeVerdictLabel(muscles[sel].verdict))}</div>
      </div>
      <Button size="xs" variant="ghost" icon="xmark" onClick={() => setSel(null)}>{t('Clear')}</Button>
    </div>}
    {ranged.map(row)}
    <h4 className="sec">{t('No volume range')}</h4>
    {countOnly.map(row)}
  </>
}

function fatigueLabel(state) {
  return t(state === 'ready' ? 'Ready' : state === 'recovering' ? 'Recovering' : 'Fatigued')
}

/** @param {MuscleBalanceProps} props */
function MuscleBalance({ body, unit, styleName, overview, win, setWin, setHard }) {
  const [view, setView] = useState('balance')
  const [sel, setSel] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const { load, rated, hardActive: on, worked, missed, max, count } = overview.muscles
  const top = showAll ? worked : overview.muscles.top
  const fatigue = overview.fatigue.values
  const strength = overview.strength.values
  const { detrained, weeks } = overview.strength
  const muscleExercises = useMemo(() => sel ? overview.exercisesFor(sel) : [], [overview, sel])
  const strengthHint = slug => weeks[slug] == null ? t('not trained') : t('Weeks since training: {0}', weeks[slug])
  const toggleSel = m => setSel(s => (s === m ? null : m))

  return <section className="card" aria-label={t('Muscles')}>
    <Segmented className="seg-range" label={t('Muscle view')} value={view} onChange={setView}
      options={[{ value: 'balance', label: t('Balance') }, { value: 'fatigue', label: t('Fatigue') }, { value: 'strength', label: t('Strength') }, { value: 'volume', label: t('Volume') }]} />
    {view === 'balance' ? <>
      <div className="card-head">
        <h2 className="cap1">{on ? t('by hard sets') : t('by sets worked')}</h2>
        {rated && <Button size="sm" icon="flame"
          onClick={() => { setHard(h => !h); setSel(null) }}>{on ? t('Hard') : t('All')}</Button>}
      </div>
      <Segmented className="seg-range" label={t('Time window')} value={win} onChange={v => { setWin(v); setSel(null) }}
        options={[{ value: 7, label: t('Week') }, { value: 30, label: '30d' }, { value: 90, label: '90d' }, { value: 0, label: t('All') }]} />
      {!count && <div className="muted small balance-none">{t('No workouts in this period yet.')}</div>}
      {!count && <BodyMap load={load} body={body} />}
      {count ? <>
        <BodyMap className="tappable" load={load} body={body} selected={sel}
          onMuscle={m => setSel(s => (s === m ? null : m))}
          getA11yLabel={slug => {
            const val = load[slug]
            if (!val) return t('{0}, {1}', muscleName(slug), on ? t('no hard sets') : t('not trained'))
            const setsText = t('{0} effective sets', Number.isInteger(val) ? `${val}.0` : fmtNum(val))
            return t('{0}, {1}', muscleName(slug), setsText)
          }} />
        <BodyMapLegend />
        {sel && <div className="muscle-inspector" role="status" aria-live="polite">
          <div className="muscle-inspector-info">
            <div className="muscle-inspector-name"><b>{muscleName(sel)}</b></div>
            <div className="muscle-inspector-val">{load[sel] ? t('{0} sets', fmtNum(load[sel])) : on ? t('no hard sets') : t('not trained')}</div>
          </div>
          <Button size="xs" variant="ghost" icon="xmark" onClick={() => setSel(null)}>{t('Clear')}</Button>
        </div>}
        {!sel && top.map(m => <div key={m} className="mrow">
          <span className="nm">{muscleName(m)}</span>
          <span className="bar"><i style={{ width: barWidth(load[m], max) }} /></span>
          <span className="v">{t('{0} sets', fmtNum(load[m]))}</span>
        </div>)}
        {!sel && worked.length > 5 && (
          <div className="more-row">
            <Button size="xs" variant="ghost" onClick={() => setShowAll(s => !s)}>
              {showAll ? t('Show top 5') : t('Show all ({0})', worked.length)}
            </Button>
          </div>
        )}
        {missed.length > 0 && <div className="missed-banner">
          <div className="missed-banner-title"><Icon name="alert" /><span>{on ? t('No hard sets in this period') : t('Not trained in this period')}</span></div>
          <div className="mchips">{missed.map(m => (
            <span
              key={m}
              className="mchip miss"
              role="button"
              tabIndex={0}
              onClick={() => setSel(m)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setSel(m)
                }
              }}
            >
              {muscleName(m)}
            </span>
          ))}</div>
        </div>}
        {!missed.length &&
          <div className="muted small note">{on
            ? t('Every muscle group got at least one hard set in this period.')
            : t('Every muscle group got some work in this period.')}</div>}
      </> : null}
    </> : view === 'volume' ? <WeeklyVolume body={body} styleName={styleName} volume={overview.weeklyVolume} sel={sel} setSel={setSel} toggleSel={toggleSel} />
    : view === 'fatigue' ? <>
      <BodyMap className="tappable hm-fatigue" load={fatigue} thresholds={FATIGUE_LEVELS} body={body} selected={sel} onMuscle={toggleSel}
        getA11yLabel={slug => t('{0}, {1}', muscleName(slug), fatigueLabel(overview.fatigue.states[slug]))} />
      <FatigueLegend />
      <div className="muted small note">{t('Fatigue shows how recently each muscle was trained. High means rest.')}</div>
      {sel && <div className="muscle-inspector fatigue" role="status" aria-live="polite">
        <div className="muscle-inspector-info">
          <div className="muscle-inspector-name"><b>{muscleName(sel)}</b></div>
          <div className="muscle-inspector-val">{fatigueLabel(overview.fatigue.states[sel])}</div>
        </div>
        <Button size="xs" variant="ghost" icon="xmark" onClick={() => setSel(null)}>{t('Clear')}</Button>
      </div>}
    </> : <>
      <BodyMap className="tappable hm-strength" load={strength} thresholds={STRENGTH_LEVELS} body={body} selected={sel} onMuscle={toggleSel}
        getA11yLabel={slug => t('{0}, {1}', muscleName(slug), barWidth(strength[slug] ?? 1, 1))} />
      <StrengthLegend />
      <div className="muted small note">{t('Strength shows retained muscle strength. Train again to reset it.')}</div>
      {sel && <>
        <div className="sec-row">
          <h4 className="sec">{t('Exercises')} · {muscleName(sel)}</h4>
          <Button size="xs" variant="ghost" icon="xmark" onClick={() => setSel(null)}>{t('Clear')}</Button>
        </div>
        <div className="small dim strength-hint">{strengthHint(sel)}</div>
        {muscleExercises.length ? muscleExercises.map(row => (
          <div key={row.id} className="strength-exercise-row">
            <div className="grow">
              <div className="row str-name">
                <span className="str-n capitalize">{row.name}</span>
                <span className="tag">{row.primary === sel ? t('primary') : t('secondary')}</span>
              </div>
              <div className="small dim">{[t('Est. 1RM {0} {1}', fmtNum(row.est), unit), fmtDate(row.estDate, true)].join(' · ')}</div>
            </div>
            <div className="str-v">
              <span className="str-kg">{fmtNum(row.current)} <span className="u">{unit}</span></span>
              <span className="str-p">{Math.round(row.decay * 100)}%</span>
            </div>
          </div>
        )) : <div className="muted small">{t('No exercises with an estimated 1RM yet.')}</div>}
      </>}
      {!sel && <div className="muted small note">{t('Tap a muscle to see its exercises.')}</div>}
      {detrained.map(slug => {
        const retained = barWidth(strength[slug], 1)
        return <div key={slug} className="mrow">
          <span className="nm">{muscleName(slug)}</span>
          <span className="bar"><i style={{ width: retained }} /></span>
          <span className="v">{retained}</span>
        </div>
      })}
    </>}
  </section>
}


function StrengthLiftRow({ lift, unit }) {
  const { peak, trainedLately } = lift
  const w = strengthWordsOf(lift, unit)
  const shownLevel = lift.current ?? lift.peak
  const filled = levelStepOf(shownLevel?.level)
  const head = w.currentLevel ?? w.untrained ?? (peak ? '' : w.lapsed ?? '')
  return <article className={'strength-lift' + (trainedLately ? '' : ' dim')} aria-label={t(lift.name)}>
    <div className="sl-head">
      <span className="nm">{t(lift.name)}</span>
      <span className="sl-level">{head}</span>
    </div>
    {shownLevel && <div className="sl-bar" aria-hidden="true">
      {LEVELS.map((name, i) => <i key={name} className={i < filled ? 'on' : ''} />)}
    </div>}
    <div className="small dim sl-meta">
      {peak && w.lapsed && <span>{w.lapsed}</span>}
      {w.needsWeighIn && <span>{w.needsWeighIn}</span>}
      {w.peak && <span>{w.peak}</span>}
      {w.next && <span>{w.next}</span>}
    </div>
  </article>
}

/** @param {StrengthLevelsCardProps} props */
function StrengthLevelsCard({ unit, overview }) {
  const nav = useNavigate()
  const reading = overview.strengthLevels
  return <section className="card strength-levels">
    <div className="card-head">
      <h2>{t('Strength levels')} <span className="card-sub">· {t('approximate')}</span></h2>
    </div>
    {reading.reason === STRENGTH_REASON.sex && <>
      <div className="muted small">{t('Set your sex under Settings, Profile to see strength levels.')}</div>
      <div className="gap8" />
      <Button size="sm" onClick={() => nav('/settings')}>{t('Open Settings')}</Button>
    </>}
    {reading.reason === STRENGTH_REASON.weighIn && <>
      <div className="muted small">{t('Log a weigh-in to see strength levels.')}</div>
      <div className="gap8" />
      <Button size="sm" icon="plus" onClick={() => weighInSheet()}>{t('Log')}</Button>
    </>}
    {!reading.reason && reading.lifts.map(lift => <StrengthLiftRow key={lift.key} lift={lift} unit={unit} />)}
    <div className="small dim note strength-foot">
      {t('Standards from Strength Level (strengthlevel.com). Approximate.')}
      <br />
      {t('Intermediate is about average among people who log their lifts.')}
    </div>
  </section>
}

function EffortCard({ overview, win, setWin }) {
  const kind = overview.scale
  const hd = overview.scaleName
  const sum = overview.effort
  const pts = sum ? sum.weeks.map(w => ({ ...w, note: t('{0} sets', fmtNum(w.sets)) })) : []
  const binLabel = b => b.tail ? (kind === 'rpe' ? '≤ ' + fmtNum(b.value) : fmtNum(b.value) + '+') : fmtNum(b.value)

  const headingId = useId()
  return <section className="card" aria-labelledby={headingId}>
    <div className="card-head">
      <h2 id={headingId}>{t('Effort')} <span className="card-sub">· {t('how close to failure')}</span></h2>
    </div>
    <Segmented className="seg-range" label={t('Time window')} value={win} onChange={setWin}
      options={[{ value: 30, label: '30d' }, { value: 90, label: '90d' }, { value: 365, label: '1Y' }, { value: 0, label: t('All') }]} />
    {sum == null ? <div className="muted small">{t('No rated sets in this period.')}</div> : <>
      <div className="effort-stats-grid">
        <div className="effort-stat-box">
          <div className="lbl">{t('average effort')}</div>
          <div className="num">{sum.avg == null ? '—' : <>{fmtNum(sum.avg)} <span className="u">{hd}</span></>}</div>
        </div>
        <div className="effort-stat-box">
          <div className="lbl">{t('at {0} {1} or harder', hd, fmtNum(sum.hardThreshold))}</div>
          <div className="num">{sum.hardPct == null ? '—' : Math.round(sum.hardPct * 100) + '%'}</div>
        </div>
      </div>
      <div className="small dim">{t('{0} of {1} finished sets rated', fmtNum(sum.rated), fmtNum(sum.done))}</div>
      {!overview.effortEnabled && <div className="small eff-off">
        <Icon name="gear" />
        <span>{t('Effort per set is switched off — turn it on in Settings to keep rating.')}</span>
      </div>}
      {pts.length > 1 && <>
        <h4 className="sec">{t('Week by week')}</h4>
        <div className="chart"><LineChart points={pts} h={140} unit={hd} invert={kind === 'rir'} /></div>
      </>}
      <h4 className="sec">{t('Where the sets land')}</h4>
      {sum.histogram.map(b => <div key={b.rir} className="mrow">
        <span className="nm">{hd} {binLabel(b)}</span>
        <span className="bar"><i className={b.hard ? '' : 'quiet'} style={{ width: b.width + '%' }} /></span>
        <span className="v">{b.n ? fmtNum(b.n) + ' · ' + b.percent + '%' : '—'}</span>
      </div>)}
      <div className="small dim note">
        {t('Most working sets belong close to failure without living there — half at the floor and half at the top average out to a healthy-looking middle.')}
      </div>
    </>}
  </section>
}

export default function Stats() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const [range, setRange] = useState(90)
  const [muscleWin, setMuscleWin] = useState(30)
  const [hard, setHard] = useState(false)
  const [effortWin, setEffortWin] = useState(90)
  const [exId, setExId] = useState(null)
  const [exMetric, setExMetric] = useState('top')
  const now = useNow()
  const overview = useMemo(() => selectStatsOverview(S, {
    now, bodyweightDays: range, muscleDays: muscleWin, effortDays: effortWin, hardOnly: hard,
  }), [S, now, range, muscleWin, effortWin, hard])
  const kind = overview.scale
  const hd = overview.scaleName
  const weighInTrend = overview.bodyweight
  const delta30 = weighInTrend.delta30
  const exHist = overview.exerciseIndex
  const curEx = exHist.some(ex => ex.id === exId) ? exId : exHist[0]?.id || null
  const exercise = useMemo(() => curEx ? selectExerciseStats(S, curEx, { now }) : null, [S, curEx, now])
  const curCardio = exercise?.mode === 'cardio'
  const curTimed = exercise?.mode === 'time'
  const exUnit = exercise?.unit || S.unit
  const exList = exercise?.recent || []
  const e1Pts = exercise?.e1rmPoints || []
  const e1Best = exercise?.e1rmBest
  const showE1 = e1Pts.length > 0
  const showEff = !!exercise?.effort?.hasCurve
  const effPts = exercise?.effort?.points || []
  const onE1 = showE1 && exMetric === 'e1rm'
  const onEff = showEff && exMetric === 'effort'
  const topPts = (exercise?.points || []).map(point => ({
    ...point, note: point.effort == null ? undefined : t('{0} {1}', hd, fmtNum(point.effort)),
  }))
  const exOpts = [{ value: 'top', label: t('Top set') }]
  if (showE1) exOpts.push({ value: 'e1rm', label: t('Est. 1RM') })
  if (showEff) exOpts.push({ value: 'effort', label: t('Effort') })

  const headline = onEff ? null : onE1
    ? { label: t('Best estimate'), value: e1Best?.est, unit: S.unit, caption: t('Estimated 1RM per workout') }
    : curCardio ? { label: t('Top speed'), value: exercise?.peak, unit: exUnit, caption: t('per workout') }
      : curTimed ? { label: t('Longest hold'), value: exercise?.peak, unit: exUnit, caption: t('per workout') }
        : { label: t('Best'), value: exercise?.best, unit: exUnit, caption: t('Best set weight per workout') }

  return <div className="page">
    <div className="hdr">
      <div>
        <h1>{t('Stats')}</h1>
        <div className="sub">{t('Progress and history')}</div>
      </div>
      <button className="iconbtn" onClick={() => nav('/history')} aria-label={t('History')}>
        <Icon name="history" />
      </button>
    </div>

    <div className="tiles stats-kpis">
      <button type="button" className="tile tappable" onClick={() => nav('/history')}>
        <span className="l">{t('Workouts')}</span>
        <div className="v">{fmtNum(overview.counts.total)}</div>
        <div className="s">{t('View history')}</div>
      </button>
      <button type="button" className="tile tappable" onClick={() => recapSheet(todayISO())}>
        <span className="l">{t('This month')}</span>
        <div className="v">{fmtNum(overview.counts.month)}</div>
        <div className="s">{t('Active days')}</div>
      </button>
      <button type="button" className="tile tappable" onClick={() => calendarSheet()}>
        <span className="l">{t('Weeks trained')}</span>
        <div className="v">{overview.counts.weeks12}<span className="u"> / 12</span></div>
        <div className="s">{t('Last 12 weeks')}</div>
      </button>
      <button type="button" className="tile tappable" onClick={() => calendarSheet()}>
        <span className="l">{t('Streak now')}</span>
        <div className="v">{fmtNum(overview.counts.streak.current)}<span className="u"> {overview.counts.streak.current === 1 ? t('week') : t('weeks')}</span></div>
        <div className="s">{t('Week streak')}</div>
      </button>
      <button type="button" className="tile tappable" onClick={() => calendarSheet()}>
        <span className="l">{t('Best streak')}</span>
        <div className="v">{fmtNum(overview.counts.streak.best)}<span className="u"> {overview.counts.streak.best === 1 ? t('week') : t('weeks')}</span></div>
        <div className="s">{t('Longest run')}</div>
      </button>
      <button type="button" className="tile tappable" onClick={() => weighInSheet()}>
        <span className="l">{t('Weight 30d')}</span>
        <div className="v" style={{ color: delta30 === null ? undefined : goalDeltaColor(deltaTowardGoal(S.targetW, (weighInTrend.latest || {}).weight || 0, delta30), delta30) }}>
          {delta30 === null ? '—' : <>{fmtSigned(delta30)}<span className="u"> {S.unit}</span></>}
        </div>
        <div className="s">{weighInTrend.latest ? fmtVol(weighInTrend.latest.weight, S.unit) : t('No weigh-ins')}</div>
      </button>
    </div>

    <div className="stats-grid">
      <section className="card ex-progress">
        <div className="card-head">
          <h2>{t('Exercise progress')}</h2>
        </div>
        {exHist.length ? <>
          <div className="sect-b ex-picker">
            <SelectRow title={t('Exercise')} sheetTitle={t('Exercise progress')} value={curEx} onChange={setExId}
              options={exHist.map(ex => ({ value: ex.id, label: <><span className="capitalize">{ex.name}</span>{ex.current ? ' · ' + fmtVol(ex.current, ex.unit) : ''}</> }))} />
          </div>
          {headline?.value ? <div className="ex-headline">
            <span className="muted small">{headline.label}</span>
            <span className="fig ex-headline-v">{fmtNum(headline.value)}<span className="u"> {headline.unit}</span></span>
            <span className="dim small">{headline.caption}</span>
          </div> : null}
          {exercise.strength && <ExerciseStrengthLine reading={exercise.strength} unit={S.unit} />}
          {exOpts.length > 1 && <Segmented className="seg-range" label={t('Exercise metric')} value={onEff ? 'effort' : onE1 ? 'e1rm' : 'top'} onChange={setExMetric} options={exOpts} />}
          <div className="chart">
            {onEff
              ? <LineChart points={effPts} h={170} unit={hd} invert={kind === 'rir'} />
              : <LineChart points={onE1 ? e1Pts : topPts} h={170} unit={exUnit} />}
          </div>
          {onEff && <div className="small muted note">{t('Average effort per workout')}</div>}
          {onE1 && <div className="dim small note">{t('Best estimate from {0} on {1} — an estimate, not a tested max.', fmtNum(e1Best.weight) + ' ' + S.unit + ' × ' + e1Best.r, fmtDate(e1Best.date, true))}</div>}
          {!onEff && !onE1 && showEff && <div className="small dim note">
            {t('A fuller dot means less left in the tank — the same weight at a lower {0} is progress the line alone does not show.', hd)}
          </div>}
          <div className="ex-sessions">
            {exList.map((p, i) => (
              <div key={i} className="exercise-session-item">
                <span className="exercise-session-date">{fmtDate(p.date, true)}</span>
                <div className="exercise-session-sets">
                  {p.sets.map((s, si) => (
                    <span key={si} className={si === p.record ? 'set-pill record' : 'set-pill'}>
                      {setLabel(curEx, s, catalogueOfProfile(S), p.targets[si])}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </> : <div className="muted small">{t('Finish your first workout to see progress curves here.')}</div>}
      </section>

      {overview.counts.total > 0 && <MuscleBalance body={S.body} unit={S.unit} styleName={trainingStyleName(trainingStyleOf(S))} overview={overview} win={muscleWin} setWin={setMuscleWin} setHard={setHard} />}

      <section className="card stats-activity">
        <div className="card-head">
          <h2>{t('Activity')} <span className="card-sub">· {t('last 12 months')} · {t('by time trained')}</span></h2>
        </div>
        <Heatmap S={S} onDay={iso => { const ws = overview.workouts.forDay(iso); if (ws.length === 1) workoutDetailSheet(ws[0]); else if (ws.length) calendarSheet(iso) }} />
      </section>

      <StrengthLevelsCard unit={S.unit} overview={overview} />
      {overview.hasEffort && <EffortCard overview={overview} win={effortWin} setWin={setEffortWin} />}

      <section className="card">
        <div className="card-head">
          <h2>{t('Body weight')}</h2>
          <div className="row bw-tools">
            <Button size="sm" icon="target" onClick={goalSheet}>{weighInTrend.goal ? fmtNum(weighInTrend.goal) : t('Goal')}</Button>
            <Button size="sm" icon="plus" onClick={() => weighInSheet()}>{t('Log')}</Button>
          </div>
        </div>
        <Segmented className="seg-range" label={t('Time window')} value={range} onChange={setRange}
          options={[{ value: 30, label: '1M' }, { value: 90, label: '3M' }, { value: 365, label: '1Y' }, { value: 0, label: t('All') }]} />
        <div className="chart"><LineChart points={weighInTrend.points} h={170} unit={S.unit} goal={weighInTrend.goal} /></div>
      </section>
    </div>

    {overview.counts.total > 0 && <section>
      <div className="sec-row">
        <h2 className="sec">{t('Recent workouts')}</h2>
        <Button size="sm" variant="ghost" trailingIcon="chevronRight" onClick={() => nav('/history')}>{t('All')} {fmtNum(overview.counts.total)}</Button>
      </div>
      <div className="list recent-list">{overview.workouts.recent.map(w => <WorkoutRow key={w.id} data={workoutRowData(S, w)} onClick={() => workoutDetailSheet(w)} />)}</div>
    </section>}
  </div>
}
