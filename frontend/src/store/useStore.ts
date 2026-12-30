import { create } from 'zustand'
import { produce, setAutoFreeze } from 'immer'
import { localTZ } from '../lib/dates.ts'
import { MOBILE, syncReminder } from '../platform/mobile.ts'
import { SEED_PLAN } from '../lib/env.ts'
import { seedPlanInto } from '../lib/plans/seed.ts'
import { createStorage, loadLocal, onStorageSync } from '../platform/storage.ts'
import { normalizeState, freshProfile, isNewerProfile, NewerProfileError, toStoredProfile } from '../lib/profile/index.ts'
import { isRecord } from '../lib/profile/plain.ts'
import { act } from '../lib/active-workout.ts'
import { actRoutine } from '../lib/routines.ts'
import { actProfile } from '../lib/profile-commands.ts'
import { setReminder } from '../lib/reminder-days.ts'
import { runEffects } from './effects.ts'
import { useUI } from './useUI.ts'
import { t } from '../lib/i18n.ts'
import type { Draft } from 'immer'
import type { ActiveCommand } from '../lib/active-workout.ts'
import type { ActResult } from '../lib/active-act.ts'
import type { RoutineCommand, RoutineResult } from '../lib/routines.ts'
import type { CommandOf, CommandType, ProfileResult } from '../lib/profile-commands.ts'
import type { Profile } from '../lib/types.ts'
import type { StorageHealth } from '../platform/storage.ts'

interface StoreState {
  S: Profile
  ready: boolean
  storageHealth: StorageHealth
  newerProfile: boolean
  unreadableLog: boolean
  startEmpty: () => void
  replaceState: (S: Profile) => void
  act: (command: ActiveCommand, send?: (command: ActiveCommand) => unknown) => ActResult
  actRoutine: (command: RoutineCommand) => RoutineResult
  actProfile: <K extends CommandType>(command: CommandOf<K>) => ProfileResult<K>
  boot: () => Promise<void>
}

setAutoFreeze(import.meta.env.MODE === 'test')

const normalizeAtEdge = (raw: unknown) => normalizeState(raw, Date.now())

const nextStamp = (held: Profile): number => {
  const ts = Number(held._ts)
  return Math.max(Date.now(), ts < Number.MAX_SAFE_INTEGER ? ts + 1 : 0)
}

const stamp = (S: Profile, held: Profile): Profile => ({ ...S, _ts: nextStamp(held) })

const stampOf = (raw: unknown): number => Number(isRecord(raw) ? raw._ts : undefined) || 0

function loadState(raw = loadLocal()) {
  if (isNewerProfile(raw)) return { S: freshProfile(), newerProfile: true }
  return { S: normalizeAtEdge(raw), newerProfile: false }
}

const hasData = (st: Profile): boolean => !!((st.workouts || []).length || (st.routines || []).length || (st.bodyweight || []).length)

export const appStorage = createStorage()

export const createStore = (storage: ReturnType<typeof createStorage> = appStorage) => create<StoreState>((set, get) => {
  storage.onHealthChange(storageHealth => set({ storageHealth }))

  const initial = loadState()

  let openedAt = 0
  let changedSinceOpening = false
  const fromOtherTabs = new Set<number>()

  const persist = (S: Profile) => {
    if (get().newerProfile || get().unreadableLog) return
    try {
      storage.save(toStoredProfile(S))
    } finally {
      set({ S })
    }
  }

  const takeOver = (next: Profile) => {
    const current = get().S
    if (current.active && current.active.id !== next.active?.id) runEffects([{ type: 'rest:stop' }, { type: 'hold:stop' }], () => get().S)
  }

  storage.onLateRead(stored => {
    if (isNewerProfile(stored)) { set({ newerProfile: true }); return false }
    const ts = stampOf(stored)
    if (ts <= openedAt || fromOtherTabs.has(ts)) return true
    const next = normalizeAtEdge(stored)
    takeOver(next)
    if (changedSinceOpening) useUI.getState().toastUntilClosed(t('Loaded your newer log. Check your last change.'))
    openedAt = ts
    changedSinceOpening = false
    if (MOBILE) void syncReminder(next)
    persist(next)
    return false
  })

  onStorageSync((incoming: unknown) => {
    if (isNewerProfile(incoming)) { set({ newerProfile: true }); return }
    const current = get().S
    const incomingTs = stampOf(incoming)
    fromOtherTabs.add(incomingTs)
    if (incomingTs > stampOf(current)) {
      const next = normalizeAtEdge(incoming)
      takeOver(next)
      set({ S: next })
    }
  })

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return
    storage.flush()
  })

  const commit = <R extends { ok: boolean }>(run: (draft: Draft<Profile>) => R): R => {
    let res = { ok: false } as R
    const next = produce(get().S, draft => {
      res = run(draft)
      if (res.ok) draft._ts = nextStamp(get().S)
    })
    if (res.ok) {
      changedSinceOpening = true
      persist(next)
    }
    return res
  }

  return {
    S: initial.S,
    ready: false,
    storageHealth: 'ok',
    newerProfile: initial.newerProfile,
    unreadableLog: false,

    startEmpty() {
      storage.replaceUnread()
      set({ unreadableLog: false })
    },

    replaceState(S) {
      storage.replaceUnread()
      persist(stamp(normalizeAtEdge(S), get().S))
    },
    act(command, send) {
      const res = commit(s => act(s, command))
      runEffects(res.effects, () => get().S, send)
      return res
    },
    actRoutine(command) {
      return commit(s => actRoutine(s, command))
    },
    actProfile(command) {
      return commit(s => actProfile(s, command, Date.now()))
    },
    async boot() {
      if (get().newerProfile) { set({ ready: true }); return }
      const { state: winner, openedAt: openedStamp, missing, unreadable } = await storage.load({
        running: () => get().S,
        overlay: x => {
          try { return normalizeAtEdge(x) } catch (e) {
            if (!(e instanceof NewerProfileError)) throw e
            set({ newerProfile: true })
            return null
          }
        },
      })
      if (get().newerProfile) { set({ ready: true }); return }
      openedAt = openedStamp
      let S = winner ?? get().S
      if (unreadable && !S._ts && !hasData(S)) { set({ unreadableLog: true, ready: true }); return }
      S = seedPlanInto(S, SEED_PLAN)
      if (MOBILE) syncReminder(S)

      const tz = localTZ()
      if (S.reminder?.on && S.reminder.tz !== tz) {
        S = { ...S }
        setReminder(S, {}, tz)
      }
      if (S !== get().S) persist(stamp(S, S))
      else if (missing.length > 0) persist(S._ts ? S : stamp(S, S))
      set({ ready: true })
    }
  }
})

export const useStore = createStore()

interface KeptMoreLists { workouts?: unknown[], bodyweight?: unknown[] }
type KeptMoreInput = (KeptMoreLists & { S?: Profile | KeptMoreLists }) | null | undefined

const countArray = (obj: KeptMoreInput, key: 'workouts' | 'bodyweight'): number => {
  const S = obj?.S ?? obj
  return Array.isArray(S?.[key]) ? S[key].length : 0
}

export function hasKeptMore(prev: KeptMoreInput, next: KeptMoreInput): boolean {
  return countArray(next, 'workouts') > countArray(prev, 'workouts') ||
         countArray(next, 'bodyweight') > countArray(prev, 'bodyweight')
}

export { hasData }
