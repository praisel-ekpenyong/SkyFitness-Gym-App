import { useState } from 'react'
import { sessionMuscleDistribution } from '../lib/muscle-load.ts'
import { useCatalogue } from '../store/useCatalogue.ts'
import { fmtNum, setCount } from '../lib/format.ts'
import { muscleName } from '../lib/muscles.ts'
import { effectiveSetsText } from '../lib/stats.ts'
import { t } from '../lib/i18n.ts'
import type { ActiveWorkout, Workout } from '../lib/types.ts'
import BodyMap from './BodyMap.tsx'
import { Button } from './ui.tsx'

interface SessionMuscleDistributionProps {
  workout: Workout | ActiveWorkout | null | undefined
  body?: string
  compact?: boolean
}

export default function SessionMuscleDistribution({ workout, body, compact = false }: SessionMuscleDistributionProps) {
  const [expanded, setExpanded] = useState(false)
  const [selectedMuscle, setSelectedMuscle] = useState<string | null>(null)
  const distribution = sessionMuscleDistribution(workout, useCatalogue())
  const load = Object.fromEntries(distribution.map(m => [m.slug, m.effectiveSets]))
  const toggle = (slug: string) => setSelectedMuscle(s => s === slug ? null : slug)
  const a11yLabel = (slug: string) => {
    return t('{0}, {1}', muscleName(slug), effectiveSetsText(load[slug], false))
  }

  const maxEffective = Math.max(...distribution.map(m => m.effectiveSets), 0)
  const visible = expanded ? distribution : distribution.slice(0, 4)

  return (
    <>
      <BodyMap
        className={'tappable' + (compact ? ' compact' : '')}
        load={load}
        body={body}
        selected={selectedMuscle}
        onMuscle={toggle}
        getA11yLabel={a11yLabel}
      />
      <div className="gap12" />
      {distribution.length === 0
        ? <div className="muted small">{t('No performed work sets in this session')}</div>
        : <div className="session-muscle-distribution">
          {visible.map(m => {
            const isSelected = selectedMuscle === m.slug
            const width = maxEffective > 0 ? Math.round((m.effectiveSets / maxEffective) * 100) + '%' : '0%'

            let subtitle = ''
            if (m.primarySets > 0 && m.assistSets > 0) {
              subtitle = m.compoundSets > 0
                ? (m.compoundSets === 1
                    ? t('{0} direct + {1} assist (1 compound set)', fmtNum(m.primarySets), fmtNum(m.assistSets))
                    : t('{0} direct + {1} assist ({2} compound sets)', fmtNum(m.primarySets), fmtNum(m.assistSets), m.compoundSets))
                : t('{0} direct + {1} assist', fmtNum(m.primarySets), fmtNum(m.assistSets))
            } else if (m.primarySets > 0) {
              subtitle = m.primarySets === 1
                ? t('1 direct set')
                : t('{0} direct sets', fmtNum(m.primarySets))
            } else if (m.assistSets > 0) {
              subtitle = m.compoundSets === 1
                ? t('{0} assist (1 compound set)', fmtNum(m.assistSets))
                : t('{0} assist ({1} compound sets)', fmtNum(m.assistSets), m.compoundSets)
            }

            return (
              <button
                key={m.slug}
                type="button"
                className={'smd-row mrow tappable' + (isSelected ? ' selected' : '')}
                style={{ textAlign: 'left' }}
                aria-pressed={isSelected}
                onClick={() => toggle(m.slug)}
              >
                <div className="smd-info grow">
                  <div className="smd-name nm">
                    {t(m.name)}
                  </div>
                  {subtitle && (
                    <div className="smd-sub ss muted small">
                      {subtitle}
                    </div>
                  )}
                </div>
                <span className="bar">
                  <i style={{ width }} />
                </span>
                <span className="v">{setCount(m.effectiveSets)}</span>
              </button>
            )
          })}

          {distribution.length > 4 && (
            <div className="more-row">
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={expanded}
                onClick={() => setExpanded(v => !v)}
              >
                {expanded ? t('Show less') : t('Show all ({0})', distribution.length)}
              </Button>
            </div>
          )}
        </div>}
    </>
  )
}

export { SessionMuscleDistribution }
