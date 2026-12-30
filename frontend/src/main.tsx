import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { MOBILE, nativeSink } from './platform/mobile.ts'
import { keepInstallPrompt } from './platform/install.ts'
import { dropLatestMark } from './platform/latest-version.ts'
import { BASE_URL } from './lib/env.ts'
import { persistOnFirstKeep } from './platform/storage.ts'
import { useStore, hasKeptMore, appStorage } from './store/useStore.ts'
import './index.css'
import { warmPhotos } from './components/Photo.tsx'
import { warmScreens } from './views/screens.tsx'

if (MOBILE) appStorage.registerSink(nativeSink)
else persistOnFirstKeep(useStore.subscribe, navigator.storage, hasKeptMore)
keepInstallPrompt()
dropLatestMark()

if ('scrollRestoration' in history) history.scrollRestoration = 'manual'

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root element for Sky to draw in.')
createRoot(root).render(
  <StrictMode><App /></StrictMode>
)

const warmChart = () => { import('./lib/body-paths.js').catch(() => {}) }
const warm = () => { warmScreens(); warmChart(); warmPhotos() }
if (window.requestIdleCallback) window.requestIdleCallback(warm, { timeout: 3000 })
else setTimeout(warm, 1500)

if (!MOBILE && 'serviceWorker' in navigator) {
  const secure = (typeof window !== 'undefined' && window.isSecureContext)
    || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
    || location.protocol === 'https:'
  if (secure) {
    const swUrl = BASE_URL + 'sw.js'
    navigator.serviceWorker.register(swUrl).catch(() => {})
  }
}
