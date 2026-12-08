import { useState } from 'react'
import { sessionMuscleDistribution } from '../lib/muscle-load.js'
import { useCatalogue } from '../store/useCatalogue.js'
import { fmtNum } from '../lib/format.js'
import { muscleName } from '../lib/muscles.js'
import { t } from '../lib/i18n.js'
import BodyMap from './BodyMap.jsx'
import { Button } from './ui.jsx'

/**
 * The Session muscle distribution: the Body map and its row list, both read from one
 * `sessionMuscleDistribution` result so the shading and the numbers cannot disagree (ADR 0040).
 * Owns the muscle selection the map and the rows share, and the map's accessible labels.
 *
 * @param {{
 *   workout: import('../lib/types.js').Workout | import('../lib/types.js').ActiveWorkout | null | undefined,
 *   body?: string,
 *   compact?: boolean,
 * }} props
 */
export default function SessionMuscleDistribution({ workout, body, compact = false }) {
  const [expanded, setExpanded] = useState(false)
  const [selectedMuscle, setSelectedMuscle] = useState(null)
  const distribution = sessionMuscleDistribution(workout, useCatalogue())
  const load = Object.fromEntries(distribution.map(m => [m.slug, m.effectiveSets]))
  /** @param {string} slug */
  const toggle = slug => setSelectedMuscle(s => s === slug ? null : slug)
  /** @param {string} slug */
  const a11yLabel = slug => {
    const val = load[slug]
    const name = muscleName(slug)
    if (!val) return t('{0}, {1}', name, t('not trained'))
    const setsText = t('{0} effective sets', Number.isInteger(val) ? `${val}.0` : fmtNum(val))
    return t('{0}, {1}', name, setsText)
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
                <span className="v">{t('{0} sets', fmtNum(m.effectiveSets))}</span>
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
