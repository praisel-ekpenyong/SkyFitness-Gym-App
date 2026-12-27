import type { ReactNode } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useUI } from '../../store/useUI.ts'
import { fmtDate, isoOf } from '../../lib/dates.ts'
import { barWidth, fmtNum, fmtVol, sentenceCase, setCount } from '../../lib/format.ts'
import { t } from '../../lib/i18n.ts'
import { MUSCLES, muscleName } from '../../lib/muscles.ts'
import { FATIGUE_LEVELS, STRENGTH_LEVELS } from '../../lib/recovery.ts'
import { effectiveSetsText, fatigueLabel, untrainedText } from '../../lib/stats.ts'
import { trainingStyleName, trainingStyleOf } from '../../lib/volume-ranges.ts'
import { volumeRangesSheet } from '../../sheets/volume.tsx'
import BodyMap from '../../components/BodyMap.tsx'
import Icon from '../../components/Icon.tsx'
import { Heading } from '../../components/PageTabs.tsx'
import { Switch } from '../../components/ui.tsx'
import { useListPlace } from './use-list-place.ts'
import type { MuscleView as View } from '../../store/useUI.ts'
import type { selectStatsOverview } from '../../lib/stats-selectors.ts'
import type { Profile } from '../../lib/types.ts'

type Overview = ReturnType<typeof selectStatsOverview>

const VIEWS: { key: View, name: string, about: string }[] = [
  { key: 'sets', name: 'Sets', about: 'what you’ve trained' },
  { key: 'fatigue', name: 'Fatigue', about: 'what needs rest' },
  { key: 'strength', name: 'Strength kept', about: 'what hasn’t faded' },
  { key: 'volume', name: 'Volume', about: 'against your range' },
]
const WINDOWS = [
  { days: 7, name: 'Week', text: 'this week' },
  { days: 30, name: '1 month', text: 'in 1 month' },
  { days: 90, name: '3 months', text: 'in 3 months' },
  { days: 0, name: 'All time', text: 'in all time' },
]
const VERDICTS = { below: { level: 1, label: 'Room for more' }, in: { level: 3, label: 'In range' }, above: { level: 4, label: 'More than your style aims for' } }
const VERDICT_LEVELS = Object.values(VERDICTS).map(({ level }) => ({ at: level, level }))

const wholeSets = (n: number) => fmtNum(n < 1 ? n : Math.round(n))

interface ShowSheetProps {
  view: View
  win: number
  hard: boolean
  rated: boolean
  close: () => void
  onView: (view: View) => void
  onWin: (days: number) => void
  onHard: (hard: boolean) => void
}

function ShowSheet({ view, win, hard, rated, close, onView, onWin, onHard }: ShowSheetProps) {
  const pick = (fn: () => void) => () => { close(); fn() }
  return <>
    <h3>{t('Show')}</h3>
    <div className="lines show">
      {VIEWS.map(v => <button key={v.key} type="button" className="line" aria-pressed={v.key === view} onClick={pick(() => onView(v.key))}>
        <span className="show-n">{t(v.name)}</span><span className="grey grow">{t(v.about)}</span>
        {v.key === view && <span className="tick"><Icon name="check" /></span>}
      </button>)}
      <fieldset className="line show-win" aria-label={t('Time window')}>
        {WINDOWS.map(w => <button key={w.days} type="button" className={w.days === win && view === 'sets' ? 'on' : ''} aria-pressed={w.days === win && view === 'sets'}
          onClick={pick(() => { onView('sets'); onWin(w.days) })}>{t(w.name)}</button>)}
      </fieldset>
      {rated && <div className="line"><span className="nm">{t('Hard sets only')}</span><Switch checked={hard} label={t('Hard sets only')} onChange={v => { close(); onView('sets'); onHard(v) }} /></div>}
    </div>
  </>
}

interface Reading {
  title: string
  side: ReactNode
  load: Record<string, number>
  thresholds?: Parameters<typeof BodyMap>[0]['thresholds']
  order: string[]
  value: (slug: string) => string
  off: (slug: string) => boolean
  sub?: (slug: string) => string
  spoken: (slug: string) => string
  about: string
}

function readView(view: View, overview: Overview, win: number, S: Profile): Reading {
  const { muscles, fatigue, strength, weeklyVolume } = overview
  if (view === 'fatigue') {
    const { values, states } = fatigue
    const tired = MUSCLES.filter(m => states[m] === 'fatigued').length
    return {
      title: t('Fatigue now'), side: tired ? t(tired === 1 ? '{0} needs rest' : '{0} need rest', tired) : t('All rested'), load: values, thresholds: FATIGUE_LEVELS,
      order: MUSCLES.toSorted((a, b) => (values[b] ?? 0) - (values[a] ?? 0)), value: m => fatigueLabel(states[m]), off: m => states[m] === 'ready',
      spoken: m => fatigueLabel(states[m]), about: t('Fatigue shows how recently each muscle was trained. High means rest.'),
    }
  }
  if (view === 'strength') {
    const { values, latest, detrained } = strength
    const trained = MUSCLES.filter(m => latest[m] != null)
    const fading = detrained.filter(m => latest[m] != null).length
    return {
      title: t('Strength kept'), side: fading ? t('{0} fading', fading) : t('None fading'), load: values, thresholds: STRENGTH_LEVELS,
      order: [...trained.toSorted((a, b) => (values[a] ?? 1) - (values[b] ?? 1)), ...MUSCLES.filter(m => latest[m] == null)],
      value: m => (latest[m] == null ? t('Not trained') : barWidth(values[m] ?? 1, 1)), off: m => latest[m] == null,
      spoken: m => (latest[m] == null ? untrainedText(false) : barWidth(values[m] ?? 1, 1)), about: t('Shows how much strength each muscle has kept. Train a muscle to bring it back up.'),
    }
  }
  if (view === 'volume') {
    const rows = weeklyVolume.muscles
    const verdict = (m: string) => { const v = rows[m].verdict; return v ? VERDICTS[v] : null }
    const sub = (m: string) => {
      const { projected, planned, range, edited } = rows[m]
      return [verdict(m) ? t(verdict(m)?.label ?? '') : t('No volume range'), range && t('{0} to {1}', range[0], range[1]), projected != null && planned > 0 && t('{0} planned', fmtNum(planned)), edited && t('edited')].filter(Boolean).join(', ')
    }
    return {
      title: t('Sets this week'), side: <button type="button" className="linekey" onClick={volumeRangesSheet}>{t('Edit ranges')}</button>,
      load: Object.fromEntries(MUSCLES.map(m => [m, verdict(m)?.level ?? 0])), thresholds: VERDICT_LEVELS,
      order: [...MUSCLES.filter(m => rows[m].range), ...MUSCLES.filter(m => !rows[m].range)], value: m => wholeSets(rows[m].done), off: m => !rows[m].done, sub,
      spoken: m => t('{0}, {1}', setCount(rows[m].done), sub(m)), about: t('{0} training style. Effective sets this week against each muscle’s volume range.', trainingStyleName(trainingStyleOf(S))),
    }
  }
  const { load, worked, missed, hardActive } = muscles
  const window = t(WINDOWS.find(w => w.days === win)?.text ?? '')
  return {
    title: t(hardActive ? 'Hard sets {0}' : 'Sets {0}', window), side: missed.length ? t('{0} not trained', missed.length) : t('All trained'), load,
    order: [...worked, ...missed], value: m => wholeSets(load[m]), off: m => !load[m], spoken: m => effectiveSetsText(load[m], hardActive),
    about: hardActive ? t('Only sets taken close to failure count here.') : t('Brighter means more sets. Helping muscles count for part of a set.'),
  }
}

interface MuscleDetailProps { slug: string, view: View, overview: Overview, unit: string }

function MuscleDetail({ slug, view, overview, unit }: MuscleDetailProps) {
  if (view === 'strength') {
    const rows = overview.exercisesFor(slug)
    return <div className="lines">
      {rows.map(row => <div key={row.id} className="line tall-line">
        <span className="nm">{sentenceCase(row.name)}<span className="sub">{t('Est. 1RM {0}, {1}', fmtVol(row.est, unit), fmtDate(row.estDate, true))}</span><span className="sub">{t(row.primary === slug ? 'Main muscle' : 'Helping muscle')}, {Math.round(row.decay * 100)}%</span></span>
        <span className="amt">{fmtNum(row.current)}</span>
      </div>)}
      {!rows.length && <p className="para">{t('No exercises with an estimated 1RM yet.')}</p>}
    </div>
  }
  const rows = { sets: overview.muscles, fatigue: overview.fatigue, volume: overview.weeklyVolume }[view].exercisesOf(slug)
  return <div className="lines">
    {rows.map(row => <div key={row.id} className="line"><span className="nm">{sentenceCase(row.name)}</span><span className="amt">{wholeSets(row.sets)}</span></div>)}
    {!rows.length && <p className="para">{t('Nothing trained this muscle in this period.')}</p>}
    {view === 'fatigue' && rows.length > 0 && <p className="para">{t('Sets from the last day you trained it.')}</p>}
  </div>
}

function useOpenMuscle() {
  const nav = useNavigate()
  const state: unknown = useLocation().state
  const [params, setParams] = useSearchParams()
  const asked = params.get('muscle')
  const sel = asked && MUSCLES.includes(asked) ? asked : null
  const opened = !!state && typeof state === 'object' && 'fromList' in state
  const { keepPlace } = useListPlace(sel)
  const open = (muscle: string) => {
    if (sel) window.scrollTo(0, 0); else keepPlace()
    setParams({ tab: 'muscles', muscle }, { replace: !!sel, state: sel ? state : { fromList: true } })
  }
  const close = () => { if (opened) void nav(-1); else setParams({ tab: 'muscles' }, { replace: true }) }
  return { sel, open, close }
}

function readingTail(view: View, reading: Reading, slug: string, win: number): string {
  if (view === 'sets') return t(WINDOWS.find(w => w.days === win)?.text ?? '')
  if (view === 'fatigue') return t('now')
  return view === 'strength' && reading.off(slug) ? '' : reading.title.toLowerCase()
}

interface MusclesPageProps { S: Profile, overview: Overview, win: number, hard: boolean }

export default function MusclesPage({ S, overview, win, hard }: MusclesPageProps) {
  const view = useUI(s => s.progress.muscleView)
  const choose = useUI(s => s.chooseProgress)
  const { sel, open, close } = useOpenMuscle()
  const reading = readView(view, overview, win, S)
  const last = sel ? overview.strength.latest[sel] : null
  const show = () => useUI.getState().openSheet(close => <ShowSheet close={close} view={view} win={win} hard={hard} rated={overview.muscles.rated}
    onView={muscleView => choose({ muscleView })} onWin={muscleDays => choose({ muscleDays })} onHard={hardOnly => choose({ hardOnly })} />, { label: t('Show') })
  const pick = (slug: string) => { if (slug === sel) close(); else open(slug) }
  return <>
    <BodyMap className={'hero-map' + (sel ? ' picking' : '')} load={reading.load} thresholds={reading.thresholds} body={S.body} selected={sel} onMuscle={pick}
      getA11yLabel={slug => t('{0}, {1}', muscleName(slug), reading.spoken(slug))} />
    <div className="muscle-head">
      <Heading>{sel ? muscleName(sel) : t('Muscles')}</Heading>
      {sel && <button type="button" className="iconbtn bare" aria-label={t('Show all muscles')} onClick={close}><Icon name="xmark" /></button>}
    </div>
    <div className="pair page-line" aria-live="polite">
      <button type="button" className="linekey" aria-haspopup="dialog" onClick={show}>
        {sel ? <span><span className="neon semi">{view === 'sets' ? setCount(Number(wholeSets(overview.muscles.load[sel]))) : reading.value(sel)}</span> {readingTail(view, reading, sel, win)}</span>
          : <span className="semi">{reading.title}</span>}<Icon name="chevronDown" />
      </button>
      <span className="grey">{sel ? last ? t('Last on {0}', fmtDate(isoOf(new Date(last)))) : t('Not trained yet') : reading.side}</span>
    </div>
    {sel ? <MuscleDetail slug={sel} view={view} overview={overview} unit={S.unit} /> : <section className={'lines' + (view === 'sets' ? ' two-up' : '')} aria-label={t('Muscles')}>
      {reading.order.map(m => <button key={m} type="button" className={'line' + (reading.off(m) ? ' off' : '')} onClick={() => pick(m)}>
        <span className="nm">{muscleName(m)}{reading.sub && <span className="sub">{reading.sub(m)}</span>}</span>
        <span className={view === 'fatigue' || (view === 'strength' && reading.off(m)) ? 'sm' : 'amt'}>{reading.value(m)}</span>
      </button>)}
    </section>}
    <p className="para">{reading.about}</p>
  </>
}
