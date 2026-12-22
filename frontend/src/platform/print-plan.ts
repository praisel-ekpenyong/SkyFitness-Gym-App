import { planPrintHTML } from './plan-print-document.ts'

import type { Profile } from '../lib/types.ts'

export function printPlan(S: Profile, owner: string): void {
  const ifr = document.createElement('iframe')
  ifr.setAttribute('aria-hidden', 'true')
  ifr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;'
  document.body.appendChild(ifr)
  const cleanup = () => { try { ifr.remove() } catch (e) {  } }
  const run = () => {
    const w = ifr.contentWindow
    if (!w) { cleanup(); return }
    w.onafterprint = cleanup
    setTimeout(cleanup, 60000)
    w.focus()
    try { w.print() } catch (e) { cleanup() }
  }
  const doc = (ifr.contentWindow as Window).document
  doc.open(); doc.write(planPrintHTML(S, owner)); doc.close()
  if (doc.readyState === 'complete') setTimeout(run, 120)
  else ifr.onload = () => setTimeout(run, 120)
}
