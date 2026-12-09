import { MOBILE } from './mobile.js'
import { t } from '../lib/i18n.js'

const EXIT_WINDOW = 2000

async function capacitorApp() {
  const { App } = await import('@capacitor/app')
  return App
}

/**
 * @param {(ev: { canGoBack?: boolean }) => void} handler
 * @returns {Promise<() => void>}
 */
async function listenBackButton(handler) {
  if (!MOBILE) return () => {}
  try {
    const App = await capacitorApp()
    const sub = await App.addListener('backButton', handler)
    return () => { void sub.remove() }
  } catch (e) {
    return () => {}
  }
}

async function exitApp() {
  try {
    const App = await capacitorApp()
    await App.exitApp()
  } catch (e) {}
}

/**
 * @typedef {object} HardwareBackDeps
 * @property {(handler: (ev: { canGoBack?: boolean }) => void) => (() => void) | Promise<() => void>} [listen]
 * @property {() => void} [goBack]
 * @property {(msg: string) => void} toast
 * @property {() => void} [exit]
 * @property {() => number} [now]
 */

/** @param {HardwareBackDeps} deps */
export function createHardwareBackAdapter({
  listen = listenBackButton,
  goBack = () => window.history.back(),
  toast,
  exit = exitApp,
  now = Date.now,
}) {
  return {
    /**
     * @param {() => boolean} handle
     * @returns {() => void}
     */
    install: handle => {
      let disposed = false
      /** @type {(() => void) | null} */
      let remove = null
      let armedAt = -Infinity

      /** @param {{ canGoBack?: boolean }} [ev] */
      const onBack = ev => {
        if (disposed) return
        if (handle()) { armedAt = -Infinity; return }
        if (ev?.canGoBack) { armedAt = -Infinity; goBack(); return }
        if (now() - armedAt < EXIT_WINDOW) { armedAt = -Infinity; void exit(); return }
        armedAt = now()
        toast(t('Press back again to exit'))
      }

      const registration = listen(onBack)
      /** @param {() => void} remover */
      const attach = remover => {
        if (disposed) remover()
        else remove = remover
      }
      if (registration instanceof Promise) void registration.then(attach).catch(() => {})
      else attach(registration)

      return () => {
        if (disposed) return
        disposed = true
        remove?.()
      }
    },
  }
}
