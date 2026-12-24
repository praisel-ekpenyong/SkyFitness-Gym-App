import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.ts'
import { catalogueOfProfile } from '../lib/catalogue.ts'
import { exCount, fmtNum } from '../lib/format.ts'
import { t } from '../lib/i18n.ts'
import { loadOfRoutine } from '../lib/muscle-load.ts'
import { planToolsSheet } from '../sheets/plan-tools.tsx'
import BodyMap from '../components/BodyMap.tsx'
import { Heading, PlanTabs } from '../components/PageTabs.tsx'
import Photo from '../components/Photo.tsx'
import { reportRefusal } from '../components/refusal.ts'
import { Button } from '../components/ui.tsx'

export default function Routines() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const actRoutine = useStore(s => s.actRoutine)
  const catalogue = catalogueOfProfile(S)
  const create = () => {
    const res = reportRefusal(actRoutine({ type: 'create' }))
    if (res.ok && res.result) void nav('/plan/r/' + res.result.id)
  }
  const count = S.routines.length
  return <div className="pg">
    <Photo name="pulldown" crop="routine" />
    <PlanTabs on="routines" />
    <div className="open-head"><Heading>{t('Routines')}</Heading></div>
    <div className="pair page-line">
      <span>{count ? t(count === 1 ? '{0} routine' : '{0} routines', fmtNum(count)) : t('None yet')}</span>
      <button type="button" className="linekey grey" onClick={planToolsSheet}>{t('Share or import')}</button>
    </div>
    <div className="lines">
      {S.routines.map(r => <button key={r.id} type="button" className="line tall-line" aria-label={t('{0}, {1}', r.name, exCount(r.ex.length))} onClick={() => { void nav('/plan/r/' + r.id) }}>
        <span className="nm">{r.name}<span className="sub">{exCount(r.ex.length)}</span></span>
        <BodyMap className="mini" load={loadOfRoutine(r, catalogue)} body={S.body} />
      </button>)}
    </div>
    <div className="pinned"><Button className="go" onClick={create}>{t('New routine')}</Button></div>
  </div>
}
