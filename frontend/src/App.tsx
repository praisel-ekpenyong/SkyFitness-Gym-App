import { lazy, Suspense, useEffect } from 'react'
import { HashRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { useStore } from './store/useStore.ts'
import { ACCENT_KEYS } from './lib/format.ts'
import { todayISO } from './lib/dates.ts'
import { catalogueOfProfile } from './lib/catalogue.ts'
import { t } from './lib/i18n.ts'
import { setNav } from './platform/nav.ts'
import { useWakeLock } from './platform/wakelock.ts'
import { confirmSheet } from './sheets/confirm.tsx'
import { startFlow } from './sheets/session.tsx'
import Icon from './components/Icon.tsx'
import { Button } from './components/ui.tsx'
import Mark from './components/Mark.tsx'
import TabBar from './components/TabBar.tsx'
import ErrorBoundary from './components/ErrorBoundary.tsx'
import Modals from './components/Modals.tsx'
import Toast from './components/Toast.tsx'
import OfflineBadge from './components/OfflineBadge.tsx'
import RestTimer from './components/RestTimer.tsx'
import Home from './views/Home.tsx'
import type { Profile } from './lib/types.ts'

const Plan = lazy(() => import('./views/Plan.tsx'))
const RoutineEdit = lazy(() => import('./views/RoutineEdit.tsx'))
const Workout = lazy(() => import('./views/Workout.tsx'))
const Stats = lazy(() => import('./views/Stats.tsx'))
const History = lazy(() => import('./views/History.tsx'))
const Library = lazy(() => import('./views/Library.tsx'))
const Settings = lazy(() => import('./views/Settings.tsx'))


function applyPrefs(theme: Profile['theme'], accent: Profile['accent']) {
  const de = document.documentElement
  de.dataset.theme = theme === 'light' ? 'light' : 'dark'
  de.dataset.accent = ACCENT_KEYS.includes(accent) ? accent : 'lime'
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (meta) meta.content = de.dataset.theme === 'light' ? '#ffffff' : '#050505'
}

const warmExerciseArt = () => import('./platform/media-warm.ts')
  .then(m => {
    const { S } = useStore.getState()
    return m.warmArt(m.exercisesToWarm(S, todayISO()), catalogueOfProfile(S))
  })
  .catch(() => {})

const confirmStartEmpty = () => confirmSheet({
  title: t('Start with an empty log?'),
  message: t('Sky will save over the data it can’t read. If you have a backup file, you can import it in Settings next.'),
  confirmText: t('Start empty'),
  danger: true,
  onConfirm: () => useStore.getState().startEmpty(),
})

function UnreadableLog() {
  return <>
    <div id="app"><div className="narrow">
      <div role="alert" className="empty error-empty">
        <div className="ico"><Icon name="alert" /></div>
        <div className="error-t d">{t('Sky can’t read your log')}</div>
        {t('Your data may still be on this device, so Sky has not changed it. Reload to try again.')}
      </div>
      <Button variant="primary" icon="reset" onClick={() => location.reload()}>{t('Reload Sky')}</Button>
      <div className="gap8" />
      <Button variant="ghost" onClick={confirmStartEmpty}>{t('Start with an empty log')}</Button>
    </div></div>
    <Modals />
  </>
}

function Shell() {
  const navigate = useNavigate()
  const loc = useLocation()
  const S = useStore(s => s.S)
  const ready = useStore(s => s.ready)
  const atRisk = useStore(s => s.storageHealth === 'at-risk')
  const newerProfile = useStore(s => s.newerProfile)
  const unreadableLog = useStore(s => s.unreadableLog)
  useEffect(() => { setNav(navigate) }, [navigate])
  useEffect(() => { applyPrefs(S.theme, S.accent) }, [S.theme, S.accent])
  useEffect(() => { document.documentElement.lang = 'en' }, [])
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])
  useWakeLock(!!S.active && S.keepAwake !== false)
  useEffect(() => {
    document.body.classList.toggle('active-session', !!S.active)
    return () => document.body.classList.remove('active-session')
  }, [!!S.active])
  useEffect(() => {
    if (!ready) return
    const h = window.requestIdleCallback ? window.requestIdleCallback(warmExerciseArt, { timeout: 5000 }) : setTimeout(warmExerciseArt, 3000)
    return () => (window.cancelIdleCallback ? window.cancelIdleCallback(h) : clearTimeout(h))
  }, [ready])
  const focused = !!S.active && loc.pathname === '/workout'
  useEffect(() => {
    document.body.classList.toggle('focus-session', focused)
    return () => document.body.classList.remove('focus-session')
  }, [focused])

  if (!ready) return (
    <div id="app"><div className="boot"><Mark size={22} /></div></div>
  )

  if (newerProfile) return (
    <div id="app"><div className="narrow">
      <div role="alert" className="empty error-empty">
        <div className="ico"><Icon name="info" /></div>
        <div className="error-t d">{t('Sky has been updated')}</div>
        {t('Your data was saved by a newer version of Sky, so this one will not open or change it. Reload to get the newer version.')}
      </div>
      <Button variant="primary" icon="reset" onClick={() => location.reload()}>{t('Reload Sky')}</Button>
    </div></div>
  )

  if (unreadableLog) return <UnreadableLog />

  return (
    <>
      <OfflineBadge />
      {atRisk && (
        <div role="alert" className="missed-banner storage-banner">
          <div className="missed-banner-title"><Icon name="alert" /><span>{t('Storage blocked')}</span></div>
          <div className="small">{t('Changes may not persist on this device — training still works for this session.')}</div>
        </div>
      )}
      <div id="app" className="vfade" key={loc.pathname}>
        <ErrorBoundary>
          <Suspense fallback={<div className="boot"><Mark size={22} /></div>}>
            <Routes>
              <Route path="/home" element={<Home />} />
              <Route path="/plan" element={<Plan />} />
              <Route path="/plan/r/:id" element={<RoutineEdit />} />
              <Route path="/workout" element={<Workout />} />
              <Route path="/stats" element={<Stats />} />
              <Route path="/history" element={<History />} />
              <Route path="/library" element={<Library />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="*" element={<Navigate to="/home" replace />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </div>
      <TabBar onStart={startFlow} />
      <RestTimer />
      <Modals />
      <Toast />
    </>
  )
}

export default function App() {
  const boot = useStore(s => s.boot)
  useEffect(() => { void boot() }, [boot])
  return <HashRouter><Shell /></HashRouter>
}
