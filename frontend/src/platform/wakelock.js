import { useEffect } from 'react'

/** @returns {boolean} */
export const wakeLockSupported = () => 'wakeLock' in navigator

let sentinel = null
let wanted = false
let pending = false

async function acquire() {
  if (!wanted || sentinel || pending || !wakeLockSupported()) return
  if (document.visibilityState !== 'visible') return
  pending = true
  try {
    const s = await navigator.wakeLock.request('screen')
    if (!wanted) { s.release().catch(() => {}); return }
    sentinel = s
    s.addEventListener('release', () => { if (sentinel === s) sentinel = null })
  } catch (e) {
    sentinel = null
  } finally { pending = false }
}

const onVisible = () => { if (document.visibilityState === 'visible') acquire() }

/** @returns {void} */
function requestWakeLock() {
  if (wanted) return
  wanted = true
  document.addEventListener('visibilitychange', onVisible)
  acquire()
}

/** @returns {void} */
function releaseWakeLock() {
  wanted = false
  document.removeEventListener('visibilitychange', onVisible)
  const s = sentinel
  sentinel = null
  if (s) s.release().catch(() => {})
}

/**
 * @param {boolean} enabled
 * @returns {void}
 */
export function useWakeLock(enabled) {
  useEffect(() => {
    if (!enabled) return
    requestWakeLock()
    return releaseWakeLock
  }, [enabled])
}
