import { MOBILE } from './mobile.ts'
import { t } from '../lib/i18n.ts'

type BackHandler = (ev: { canGoBack?: boolean }) => void

const EXIT_WINDOW = 2000

async function capacitorApp() {
  const { App } = await import('@capacitor/app')
  return App
}

async function listenBackButton(handler: BackHandler): Promise<() => void> {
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

interface HardwareBackDeps {
  listen?: (handler: BackHandler) => (() => void) | Promise<() => void>
  goBack?: () => void
  toast: (msg: string) => void
  exit?: () => void
  now?: () => number
}

export function createHardwareBackAdapter({
  listen = listenBackButton,
  goBack = () => window.history.back(),
  toast,
  exit = exitApp,
  now = Date.now,
}: HardwareBackDeps) {
  return {
    install: (handle: () => boolean): (() => void) => {
      let disposed = false
      let remove: (() => void) | null = null
      let armedAt = -Infinity

      const onBack = (ev?: { canGoBack?: boolean }) => {
        if (disposed) return
        if (handle()) { armedAt = -Infinity; return }
        if (ev?.canGoBack) { armedAt = -Infinity; goBack(); return }
        if (now() - armedAt < EXIT_WINDOW) { armedAt = -Infinity; void exit(); return }
        armedAt = now()
        toast(t('Press back again to exit'))
      }

      const registration = listen(onBack)
      const attach = (remover: () => void) => {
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
