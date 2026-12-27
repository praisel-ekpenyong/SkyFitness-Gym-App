import { MOBILE, installed } from './mobile.ts'

interface InstallPrompt extends Event { prompt: () => Promise<unknown> }

const isInstallPrompt = (ev: Event): ev is InstallPrompt => 'prompt' in ev && typeof ev.prompt === 'function'

export type PhoneBrowser = 'safari' | 'iphone' | 'android'

const IOS_BROWSER = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|GSA\//

export function phoneBrowser(): PhoneBrowser | null {
  if (MOBILE) return null
  const { userAgent, maxTouchPoints } = navigator
  if (/android/i.test(userAgent)) return 'android'
  const iPad = /Macintosh/.test(userAgent) && maxTouchPoints > 1
  if (!iPad && !/iPhone|iPad|iPod/.test(userAgent)) return null
  return IOS_BROWSER.test(userAgent) ? 'iphone' : 'safari'
}

export const browserToInstallFrom = (): PhoneBrowser | null => (installed() ? null : phoneBrowser())

let offered: InstallPrompt | null = null

export function keepInstallPrompt() {
  window.addEventListener('beforeinstallprompt', ev => {
    if (phoneBrowser() !== 'android' || !isInstallPrompt(ev)) return
    ev.preventDefault()
    offered = ev
  })
  window.addEventListener('appinstalled', () => { offered = null })
}

export const canPromptInstall = () => offered !== null

export async function promptInstall(): Promise<void> {
  const prompt = offered
  offered = null
  try { await prompt?.prompt() } catch {}
}
