import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { MOBILE, nativeSink } from './platform/mobile.ts'
import { BASE_URL } from './lib/env.ts'
import { persistOnFirstKeep } from './platform/storage.ts'
import { useStore, hasKeptMore, appStorage } from './store/useStore.ts'
import '@fontsource-variable/special-gothic/wght.css'
import '@fontsource/special-gothic-expanded-one/400.css'
import './index.css'

if (MOBILE) appStorage.registerSink(nativeSink)
else persistOnFirstKeep(useStore.subscribe, navigator.storage, hasKeptMore)

if ('scrollRestoration' in history) history.scrollRestoration = 'manual'

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root element for Sky to draw in.')
createRoot(root).render(
  <StrictMode><App /></StrictMode>
)

const warmScreens = () => [
  import('./views/Workout.tsx'), import('./views/Plan.tsx'), import('./views/RoutineEdit.tsx'),
  import('./views/Stats.tsx'), import('./views/History.tsx'), import('./views/Library.tsx'),
  import('./views/Settings.tsx'), import('./lib/body-paths.js'),
].forEach(p => p.catch(() => {}))
if (window.requestIdleCallback) window.requestIdleCallback(warmScreens, { timeout: 3000 })
else setTimeout(warmScreens, 1500)

if (!MOBILE && 'serviceWorker' in navigator) {
  const secure = (typeof window !== 'undefined' && window.isSecureContext)
    || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
    || location.protocol === 'https:'
  if (secure) {
    const swUrl = BASE_URL + 'sw.js'
    navigator.serviceWorker.register(swUrl).catch(() => {})
  }
}
