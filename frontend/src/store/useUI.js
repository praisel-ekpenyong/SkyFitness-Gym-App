import { create } from 'zustand'
import { uid } from '../lib/format.ts'
import { playTimerComplete, playTimerWarning, vibrate } from '../platform/sound.ts'
import { maybeRestNotification, requestRestNotificationPermission } from '../platform/rest-notifications.ts'
import { cancelRestAlert, scheduleRestAlert } from '../platform/rest-alert.ts'
import { t } from '../lib/i18n.ts'

/** @typedef {{ left: number, total: number, endsAt: number, label?: string }} Countdown */

/**
 * @param {() => Countdown | null} read
 * @param {(next: Countdown) => void} write
 * @param {() => boolean} soundOn
 * @param {(snd: boolean, current: Countdown) => void} complete
 */
const countdownTick = (read, write, soundOn, complete) => () => {
  const current = read()
  if (!current) return
  const left = Math.max(0, Math.round((current.endsAt - Date.now()) / 1000))
  if (left === current.left) return
  const snd = soundOn()
  if (left <= 0) { complete(snd, current); return }
  if (left <= 3) playTimerWarning(snd)
  write({ ...current, left })
}

const mustRead = soundOn => {
  if (typeof soundOn !== 'function') throw new TypeError('A timer needs a soundOn getter for the live sound setting')
}

let toastTm = null
let timerInt = null
let timerTick = null
let workInt = null
let workTick = null
let workDone = null

const clearRestTimer = () => {
  if (timerInt) clearInterval(timerInt); timerInt = null
  if (timerTick) document.removeEventListener('visibilitychange', timerTick); timerTick = null
}

/** @param {number} left */
const endingOnScreen = left => left <= 1 && !document.hidden

export const useUI = create((set, get) => ({
  sheets: [],
  toastMsg: '',
  timer: null,
  work: null,

  openSheet(render, { kind = 'sheet', locked = false, label } = {}) {
    const id = uid()
    set(s => ({ sheets: [...s.sheets, { id, render, kind, locked, label }] }))
    const close = () => get().closeSheet(id)
    return { id, close, lock: v => set(s => ({ sheets: s.sheets.map(x => x.id === id ? { ...x, locked: v } : x) })) }
  },
  closeSheet(id) { set(s => ({ sheets: s.sheets.filter(x => x.id !== id) })) },
  closeAll() { set({ sheets: [] }) },

  toast(msg) {
    set({ toastMsg: msg })
    clearTimeout(toastTm)
    toastTm = setTimeout(() => set({ toastMsg: '' }), 2200)
  },

  /**
   * @param {number} sec
   * @param {() => boolean} soundOn
   */
  startRest(sec, soundOn) {
    mustRead(soundOn)
    get().stopRest()
    const endsAt = Date.now() + sec * 1000
    set({ timer: { left: sec, total: sec, endsAt } })
    requestRestNotificationPermission()
    scheduleRestAlert(endsAt)
    /** @param {Countdown} timer */
    const write = timer => {
      set({ timer })
      if (endingOnScreen(timer.left)) cancelRestAlert()
    }
    timerTick = countdownTick(() => get().timer, write, soundOn, snd => {
      playTimerComplete(snd); maybeRestNotification(); get().toast(t('Rest over — next set!'))
      if (!document.hidden) cancelRestAlert()
      clearRestTimer()
      set({ timer: null })
    })
    timerInt = setInterval(timerTick, 1000)
    document.addEventListener('visibilitychange', timerTick)
  },
  addRest(sec) {
    const tm = get().timer
    if (!tm) return
    const left = tm.left + sec
    if (left <= 0) { get().stopRest(); return }
    const next = { ...tm, left, total: tm.total + sec, endsAt: tm.endsAt + sec * 1000 }
    set({ timer: next })
    if (endingOnScreen(next.left)) cancelRestAlert()
    else scheduleRestAlert(next.endsAt)
  },
  stopRest() {
    clearRestTimer()
    cancelRestAlert()
    set({ timer: null })
  },

  /** @param {() => boolean} soundOn */
  startWork(sec, label, onDone, soundOn) {
    mustRead(soundOn)
    get().stopWork()
    get().stopRest()
    const total = Math.max(1, Math.round(sec) || 1)
    const endsAt = Date.now() + total * 1000
    workDone = onDone
    set({ work: { left: total, total, endsAt, label } })
    workTick = countdownTick(() => get().work, work => set({ work }), soundOn, (snd, wk) => {
      playTimerComplete(snd)
      const done = workDone
      get().stopWork()
      if (done) done(wk.total)
    })
    workInt = setInterval(workTick, 1000)
    document.addEventListener('visibilitychange', workTick)
  },
  finishWorkEarly() {
    const wk = get().work
    if (!wk) return
    const elapsed = Math.max(1, wk.total - wk.left)
    const done = workDone
    vibrate(30)
    get().stopWork()
    if (done) done(elapsed)
  },
  stopWork() {
    if (workInt) clearInterval(workInt); workInt = null
    if (workTick) document.removeEventListener('visibilitychange', workTick); workTick = null
    workDone = null
    set({ work: null })
  }
}))
