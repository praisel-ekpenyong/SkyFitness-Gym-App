import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.ts'
import { exCount } from '../lib/format.ts'
import { DAYN, parseDay } from '../lib/dates.ts'
import { t } from '../lib/i18n.ts'
import { loadOfRoutine } from '../lib/muscle-load.ts'
import { catalogueOfProfile } from '../lib/catalogue.ts'
import { dayAssignSheet } from '../sheets/schedule.tsx'
import { planToolsSheet } from '../sheets/plan-tools.tsx'
import BodyMap from '../components/BodyMap.tsx'
import Icon from '../components/Icon.tsx'
import { useToday } from '../components/use-today.ts'
import { Button } from '../components/ui.tsx'
import StarterCard from '../components/StarterCard.tsx'
import { fitName, stackClasses, NAME_LAYOUTS } from '../lib/name-fit.ts'
import { reportRefusal } from '../components/refusal.ts'

export default function Plan() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const actRoutine = useStore(s => s.actRoutine)
  const todayWd = parseDay(useToday()).getDay()

  const addRoutine = () => {
    const res = reportRefusal(actRoutine({ type: 'create' }))
    if (res.ok && res.result) nav('/plan/r/' + res.result.id)
  }

  return <div className="page">
    <div className="hdr">
      <div><h1>{t('Plan')}</h1><div className="sub">{t('Your weekly routine')}</div></div>
      <button className="btn sm plain hdr-act" onClick={planToolsSheet} aria-label={t('Share your plan')}><Icon name="upload" />{t('Share')}</button>
    </div>
    {!S.routines.length ? <div className="cols"><StarterCard onBuild={addRoutine} /></div> : <div className="cols">
      <section>
        <h2 className="sec sec-first">{t('Week schedule')}</h2>
        <div className="wk-list">
          {[1, 2, 3, 4, 5, 6, 0].map(d => {
            const r = S.routines.find(x => x.id === S.week[d])
            const today = d === todayWd
            return <button key={d} className={'wk-row' + (r ? '' : ' off') + (today ? ' today' : '')}
              aria-label={t('{0}: {1}', t(DAYN[d]), r ? r.name : t('Rest'))} aria-current={today ? 'date' : undefined}
              onClick={() => dayAssignSheet(d)}>
              <span className="wk-text">
                <span className={'wk-name' + (r ? ' d' : '')}>{r ? r.name : t('Rest')}</span>
                <span className="wk-day">{today ? t('{0} · {1}', t(DAYN[d]), t('Today')) : t(DAYN[d])}</span>
              </span>
              {r && <span className="wk-meta-c">{exCount(r.ex.length)}</span>}
              <Icon name="chevronRight" className="chev" />
            </button>
          })}
        </div>
      </section>
      <section>
        <div className="sec-row sec-first">
          <h2 className="sec">{t('Routines')}</h2>
          <Button size="sm" icon="plus" onClick={addRoutine}>{t('New')}</Button>
        </div>
        <div className="rt-list">{S.routines.map(r => (
          <button key={r.id} className={'rt-card' + stackClasses(fitName(r.name, NAME_LAYOUTS.card))} aria-label={t('{0}, {1}', r.name, exCount(r.ex.length))} onClick={() => nav('/plan/r/' + r.id)}>
            <span className="rt-text">
              <span className="rt-name d">{r.name}</span>
              <span className="rt-meta">{exCount(r.ex.length)}</span>
            </span>
            <span className="rt-map"><BodyMap load={loadOfRoutine(r, catalogueOfProfile(S))} body={S.body} /></span>
          </button>
        ))}</div>
      </section>
    </div>}
  </div>
}
