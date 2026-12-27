import { create } from 'zustand'
import { uid } from '../lib/format.ts'
import { playTimerComplete, playTimerWarning, vibrate } from '../platform/sound.ts'
import { maybeRestNotification, requestRestNotificationPermission } from '../platform/rest-notifications.ts'
import { cancelRestAlert, scheduleRestAlert } from '../platform/rest-alert.ts'
import { keepHold, keepRest, keptRest } from '../platform/storage.ts'
import { t } from '../lib/i18n.ts'
import type { ReactNode } from 'react'

interface Countdown { left: number, total: number, endsAt: number, label?: string }
type SheetKind = 'sheet' | 'center' | 'full'
type SheetRender = (close: () => void) => ReactNode
interface SheetOptions { kind?: SheetKind, locked?: boolean, label?: string, onBlocked?: () => void }
export interface OpenSheet { id: string, render: SheetRender, kind: SheetKind, locked: boolean, label?: string, asks?: boolean, onBlocked?: () => void }
interface SheetHandle { id: string, close: () => void, lock: (locked: boolean) => void }

export type ToastTone = 'done' | 'failed'
export type MuscleView = 'sets' | 'fatigue' | 'strength' | 'volume'
export interface ProgressChoices { weightDays: number, effortDays: number, muscleDays: number, hardOnly: boolean, muscleView: MuscleView }

export interface LibraryPlace { search: string, q: string, y: number, picked: { place: string, muscle: string, eq: string, shown: number } | null }
const LIBRARY_TOP: LibraryPlace = { search: '', q: '', y: 0, picked: null }

interface UIState {
  sheets: OpenSheet[]
  toastMsg: string
  toastClaimsSaved: boolean
  toastStays: boolean
  toastTone: ToastTone | null
  lift: string | null
  progress: ProgressChoices
  library: LibraryPlace | null
  timer: Countdown | null
  restOver: number | null
  work: Countdown | null
  openSheet: (render: SheetRender, options?: SheetOptions) => SheetHandle
  closeSheet: (id: string) => void
  dismissSheet: (id: string) => void
  closeAll: () => void
  toast: (msg: string, tone?: ToastTone) => void
  toastSaved: (msg: string) => void
  toastUntilClosed: (msg: string) => void
  closeToast: () => void
  holdToast: () => void
  releaseToast: () => void
  chooseProgress: (choices: Partial<ProgressChoices>) => void
  keepLibrary: (place: Partial<LibraryPlace>) => void
  startRest: (sec: number, soundOn: () => boolean) => void
  resumeRest: (soundOn: () => boolean) => void
  addRest: (sec: number) => void
  stopRest: () => void
  clearRestOver: () => void
  startWork: (sec: number, label: string, onDone: (elapsed: number) => void, soundOn: () => boolean, until?: number) => void
  finishWorkEarly: () => void
  stopWork: () => void
}

const countdownTick = (read: () => Countdown | null, write: (next: Countdown) => void, soundOn: () => boolean, complete: (snd: boolean, current: Countdown) => void) => () => {
  const current = read()
  if (!current) return
  const left = Math.max(0, Math.round((current.endsAt - Date.now()) / 1000))
  if (left === current.left) return
  const snd = soundOn()
  if (left <= 0) { complete(snd, current); return }
  if (left <= 3) playTimerWarning(snd)
  write({ ...current, left })
}

const mustRead = (soundOn: unknown) => {
  if (typeof soundOn !== 'function') throw new TypeError('A timer needs a soundOn getter for the live sound setting')
}

let toastTm: ReturnType<typeof setTimeout> | undefined
let timerInt: ReturnType<typeof setInterval> | null = null
let timerTick: (() => void) | null = null
let workInt: ReturnType<typeof setInterval> | null = null
let workTick: (() => void) | null = null
let workDone: ((elapsed: number) => void) | null = null

const clearRestTimer = () => {
  if (timerInt) clearInterval(timerInt); timerInt = null
  if (timerTick) document.removeEventListener('visibilitychange', timerTick); timerTick = null
}

const REST_OVER_MS = 60 * 60 * 1000

const endingOnScreen = (left: number) => left <= 1 && !document.hidden

export const useUI = create<UIState>((set, get) => ({
  sheets: [],
  toastMsg: '',
  toastClaimsSaved: false,
  toastStays: false,
  toastTone: null,
  lift: null,
  progress: { weightDays: 90, effortDays: 90, muscleDays: 30, hardOnly: false, muscleView: 'sets' },
  library: null,
  timer: null,
  restOver: null,
  work: null,

  openSheet(render, { kind = 'sheet', locked = false, label, onBlocked } = {}) {
    const id = uid()
    set(s => ({ sheets: [...s.sheets, { id, render, kind, locked, label, asks: !!onBlocked, onBlocked }] }))
    const close = () => get().closeSheet(id)
    return { id, close, lock: v => set(s => ({ sheets: s.sheets.map(x => x.id === id ? { ...x, locked: v } : x) })) }
  },
  closeSheet(id) { set(s => ({ sheets: s.sheets.filter(x => x.id !== id) })) },
  dismissSheet(id) {
    const sheet = get().sheets.find(x => x.id === id)
    if (sheet?.locked) sheet.onBlocked?.()
    else get().closeSheet(id)
  },
  closeAll() { set({ sheets: [] }) },

  toast(msg, tone) {
    set({ toastMsg: msg, toastClaimsSaved: false, toastStays: false, toastTone: tone ?? null })
    get().releaseToast()
  },
  toastSaved(msg) {
    get().toast(msg, 'done')
    set({ toastClaimsSaved: true })
  },
  toastUntilClosed(msg) {
    get().toast(msg, 'failed')
    get().holdToast()
    set({ toastStays: true })
  },
  closeToast() {
    get().holdToast()
    set({ toastMsg: '' })
  },
  holdToast() { clearTimeout(toastTm) },
  releaseToast() {
    const { toastMsg, toastStays, closeToast, holdToast } = get()
    holdToast()
    if (!toastStays) toastTm = setTimeout(closeToast, Math.max(2200, toastMsg.length * 60))
  },

  keepLibrary(place) { set(s => ({ library: { ...(s.library ?? LIBRARY_TOP), ...place } })) },
  chooseProgress(choices) { set(s => ({ progress: { ...s.progress, ...choices } })) },

  startRest(sec, soundOn) {
    mustRead(soundOn)
    countRest({ left: sec, total: sec, endsAt: Date.now() + sec * 1000 }, soundOn)
    requestRestNotificationPermission()
  },
  resumeRest(soundOn) {
    mustRead(soundOn)
    const { endsAt, total } = keptRest() ?? { endsAt: 0, total: 0 }
    const left = Math.min(total, Math.round((endsAt - Date.now()) / 1000))
    if (left > 0) countRest({ left, total, endsAt: Math.min(endsAt, Date.now() + total * 1000) }, soundOn)
    else if (Date.now() - endsAt < REST_OVER_MS) set({ restOver: endsAt })
    else keepRest(null)
  },
  addRest(sec) {
    const tm = get().timer
    if (!tm) return
    const left = tm.left + sec
    if (left <= 0) { get().stopRest(); return }
    const next = { ...tm, left, total: tm.total + sec, endsAt: tm.endsAt + sec * 1000 }
    set({ timer: next })
    keepRest(next)
    if (endingOnScreen(next.left)) cancelRestAlert()
    else scheduleRestAlert(next.endsAt)
  },
  stopRest() {
    clearRestTimer()
    cancelRestAlert()
    keepRest(null)
    set({ timer: null, restOver: null })
  },
  clearRestOver() {
    if (get().restOver === null) return
    keepRest(null)
    set({ restOver: null })
  },

  startWork(sec, label, onDone, soundOn, until) {
    mustRead(soundOn)
    get().stopWork()
    get().stopRest()
    const total = Math.max(1, Math.round(sec) || 1)
    const endsAt = Math.min(until ?? Infinity, Date.now() + total * 1000)
    workDone = onDone
    set({ work: { left: Math.max(1, Math.round((endsAt - Date.now()) / 1000)), total, endsAt, label } })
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
    keepHold(null)
    set({ work: null })
  }
}))

function countRest(rest: Countdown, soundOn: () => boolean) {
  useUI.getState().stopRest()
  useUI.setState({ timer: rest })
  keepRest(rest)
  scheduleRestAlert(rest.endsAt)
  const write = (timer: Countdown) => {
    useUI.setState({ timer })
    if (endingOnScreen(timer.left)) cancelRestAlert()
  }
  timerTick = countdownTick(() => useUI.getState().timer, write, soundOn, (snd, { endsAt }) => {
    playTimerComplete(snd)
    maybeRestNotification()
    if (useUI.getState().sheets.length) useUI.getState().toast(t('Time for your next set'))
    if (!document.hidden) cancelRestAlert()
    clearRestTimer()
    useUI.setState({ timer: null, restOver: endsAt })
  })
  timerInt = setInterval(timerTick, 1000)
  document.addEventListener('visibilitychange', timerTick)
}
