import { useEffect, useState } from 'react'
import { MUSCLES, INERT, muscleName } from '../lib/muscles.ts'
import { levelsOf } from '../lib/muscle-load.ts'
import { t } from '../lib/i18n.ts'

type Side = 'front' | 'back'
interface BodyView { vb: string, p: Record<string, string[]> }
type BodyPaths = Record<string, Record<Side, BodyView>>

export const FRAMES: Record<string, Record<Side, string>> = {
  male: { front: '0 95 727 1280', back: '718 95 727 1280' },
  female: { front: '0 0 650 1450', back: '823 0 650 1450' },
}

let CACHE: BodyPaths | null = null
let PENDING: Promise<BodyPaths> | null = null

const loadBodyPaths = (): Promise<BodyPaths> => import('../lib/body-paths.js').then(m => (CACHE = m.default))

function useBodyPaths() {
  const [paths, setPaths] = useState(CACHE)
  useEffect(() => {
    if (CACHE) return
    let alive = true
    PENDING = PENDING || loadBodyPaths()
    PENDING.then(p => { if (alive) setPaths(p) }).catch(() => {})
    return () => { alive = false }
  }, [])
  return paths
}

interface MuscleSelection {
  onMuscle?: (slug: string) => void
  selected?: string | null
  getA11yLabel?: (slug: string, level: number) => string
}
interface ViewProps extends MuscleSelection {
  view: BodyView
  viewKey: Side
  levels: Record<string, number>
  primaryOf: (slug: string) => Side
}

function View({ view, viewKey, levels, onMuscle, selected, primaryOf, getA11yLabel }: ViewProps) {
  return (
    <svg className="bm-v" viewBox={view.vb} role={onMuscle ? 'group' : 'img'} aria-label={onMuscle ? t('Body map') : t('Trained muscles map')}>
      {INERT.map(slug => (view.p[slug] || []).map((d, i) =>
        <path key={slug + i} className="bm-sil" d={d} aria-hidden="true" />))}
      {MUSCLES.map(slug => (view.p[slug] || []).map((d, i) => {
        const isPrimary = !!onMuscle && i === 0 && primaryOf(slug) === viewKey
        const label = isPrimary
          ? (getA11yLabel ? getA11yLabel(slug, levels[slug]) : muscleName(slug))
          : undefined
        return (
          <path
            key={slug + i}
            role={isPrimary ? 'button' : undefined}
            tabIndex={isPrimary ? 0 : undefined}
            focusable={isPrimary ? undefined : 'false'}
            aria-label={label}
            aria-hidden={!isPrimary && onMuscle ? true : undefined}
            aria-pressed={isPrimary ? (selected === slug) : undefined}
            className={'bm-m l' + (levels[slug] || 0) + (selected === slug ? ' sel' : '')}
            d={d}
            onClick={onMuscle ? () => onMuscle(slug) : undefined}
            onKeyDown={isPrimary ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onMuscle(slug) } } : undefined}
          >
            {isPrimary ? <title>{label}</title> : null}
          </path>
        )
      }))}
    </svg>
  )
}

interface BodyMapProps extends MuscleSelection {
  load?: Record<string, number>
  thresholds?: Parameters<typeof levelsOf>[1]
  body?: string
  className?: string
}

export default function BodyMap({ load = {}, thresholds, body = 'male', onMuscle, selected, className = '', getA11yLabel }: BodyMapProps) {
  const paths = useBodyPaths()
  const levels = levelsOf(load, thresholds)
  const frames = FRAMES[body] || FRAMES.male
  const g = paths && (paths[body] || paths.male)
  const primaryOf = (slug: string): Side => (g?.front.p[slug] ? 'front' : 'back')
  const trainedCount = !onMuscle ? Object.keys(load || {}).filter(k => (load[k] || 0) > 0).length : 0
  const staticAriaLabel = !onMuscle
    ? (trainedCount > 0 ? t('Trained muscles map ({0} muscles trained)', trainedCount) : t('Trained muscles map'))
    : undefined
  return (
    <div className={'bodymap ' + className} role={!onMuscle ? 'img' : undefined} aria-label={staticAriaLabel}>
      {g ? <>
        <View view={g.front} viewKey="front" levels={levels} onMuscle={onMuscle} selected={selected} primaryOf={primaryOf} getA11yLabel={getA11yLabel} />
        <View view={g.back} viewKey="back" levels={levels} onMuscle={onMuscle} selected={selected} primaryOf={primaryOf} getA11yLabel={getA11yLabel} />
      </> : <>
        <svg className="bm-v" viewBox={frames.front} aria-hidden="true" />
        <svg className="bm-v" viewBox={frames.back} aria-hidden="true" />
      </>}
    </div>
  )
}

export function BodyMapLegend() {
  return <div className="hm-legend">
    {t('Less')} <div className="hm-c l0" /><div className="hm-c l1" /><div className="hm-c l2" />
    <div className="hm-c l3" /><div className="hm-c l4" /> {t('More')}
  </div>
}
