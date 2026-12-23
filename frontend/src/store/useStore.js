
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
import { runEffects } from './effects.js'

/** @typedef {import('../lib/active-workout.ts').ActiveCommand} ActiveCommand */
/** @typedef {import('../lib/types.ts').Profile} Profile */
/** @typedef {import('../lib/active-act.ts').ActResult} ActResult */
/** @typedef {import('../lib/routines.ts').RoutineCommand} RoutineCommand */
/** @typedef {import('../lib/routines.ts').RoutineResult} RoutineResult */
/** @typedef {import('../lib/profile-commands.ts').ProfileCommand} ProfileCommand */
/** @typedef {import('../lib/profile-commands.ts').ProfileResult} ProfileResult */
/** @typedef {import('immer').Draft<Profile>} ProfileDraft */

/**
 * @typedef {Object} StoreState
 * @property {Profile} S
 * @property {boolean} ready
 * @property {import('../platform/storage.ts').StorageHealth} storageHealth
 * @property {boolean} newerProfile
 * @property {(mut: (draft: ProfileDraft) => void) => void} update
 * @property {(S: Profile) => void} replaceState
 * @property {(command: ActiveCommand, send?: (command: ActiveCommand) => unknown) => ActResult} act
 * @property {(command: RoutineCommand) => RoutineResult} actRoutine
 * @property {(command: ProfileCommand) => ProfileResult} actProfile
 * @property {() => Promise<void>} boot
 */

setAutoFreeze(import.meta.env.MODE === 'test')

/** @param {unknown} raw */
const normalizeAtEdge = raw => normalizeState(raw, Date.now())

/**
 * @param {Profile} S
 * @returns {Profile}
 */
const stamp = S => ({ ...S, _ts: Date.now() })

function loadState(raw = loadLocal()) {
  if (isNewerProfile(raw)) return { S: freshProfile(), newerProfile: true }
  return { S: normalizeAtEdge(raw), newerProfile: false }
}

/**
 * @param {Profile} st
 * @returns {boolean}
 */
const hasData = st => !!((st.workouts || []).length || (st.routines || []).length || (st.bodyweight || []).length)

export const appStorage = createStorage()

/** @param {ReturnType<typeof import('../platform/storage.ts').createStorage>} [storage] */
export const createStore = (storage = appStorage) => create(/** @type {import('zustand').StateCreator<StoreState>} */ ((set, get) => {
  storage.onHealthChange(storageHealth => set({ storageHealth }))

  const initial = loadState()

  /** @param {Profile} S */
  const persist = S => {
    if (get().newerProfile) return
    try {
      storage.save(toStoredProfile(S))
    } finally {
      set({ S })
    }
  }

  onStorageSync(/** @param {unknown} incoming */ incoming => {
    if (isNewerProfile(incoming)) { set({ newerProfile: true }); return }
    const current = get().S
    const incomingTs = Number(isRecord(incoming) ? incoming._ts : undefined) || 0
    const currentTs = Number(current?._ts) || 0
    if (incomingTs > currentTs) {
      const next = normalizeAtEdge(incoming)
      if (current.active && current.active.id !== next.active?.id) runEffects([{ type: 'rest:stop' }, { type: 'hold:stop' }], () => get().S)
      set({ S: next })
    }
  })

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return
    storage.flush()
  })

  /**
   * @template {{ ok: boolean }} R
   * @param {(draft: ProfileDraft) => R} run
   * @returns {R}
   */
  const commit = run => {
    let res = /** @type {R} */ ({ ok: false })
    const next = produce(get().S, draft => {
      res = run(draft)
      if (res.ok) draft._ts = Date.now()
    })
    if (res.ok) persist(next)
    return res
  }

  return {
    S: initial.S,
    ready: false,
    storageHealth: 'ok',
    newerProfile: initial.newerProfile,

    update(mut) {
      persist(produce(get().S, draft => {
        mut(draft)
        draft._ts = Date.now()
      }))
    },
    replaceState(S) { persist(stamp(normalizeAtEdge(S))) },
    /**
     * @param {ActiveCommand} command
     * @param {(command: ActiveCommand) => unknown} [send]
     */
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
      let S = get().S
      const { state: winner, missing } = await storage.load({
        running: S,
        overlay: x => {
          try { return normalizeAtEdge(x) } catch (e) {
            if (!(e instanceof NewerProfileError)) throw e
            set({ newerProfile: true })
            return null
          }
        },
      })
      if (get().newerProfile) { set({ ready: true }); return }
      if (winner) S = winner
      S = seedPlanInto(S, SEED_PLAN)
      if (MOBILE) syncReminder(S)

      const tz = localTZ()
      if (S.reminder?.on && S.reminder.tz !== tz) {
        S = { ...S }
        setReminder(S, {}, tz)
      }
      if (S !== get().S) persist(stamp(S))
      else if (missing.length > 0) persist(S._ts ? S : stamp(S))
      set({ ready: true })
    }
  }
}))

export const useStore = createStore()

/** @typedef {{ S?: Profile | { workouts?: unknown[], bodyweight?: unknown[] }, workouts?: unknown[], bodyweight?: unknown[] } | null | undefined} KeptMoreInput */

/**
 * @param {KeptMoreInput} obj
 * @param {'workouts' | 'bodyweight'} key
 * @returns {number}
 */
const countArray = (obj, key) => {
  const S = obj?.S ?? obj
  return Array.isArray(S?.[key]) ? S[key].length : 0
}

/**
 * @param {KeptMoreInput} prev
 * @param {KeptMoreInput} next
 * @returns {boolean}
 */
export function hasKeptMore(prev, next) {
  return countArray(next, 'workouts') > countArray(prev, 'workouts') ||
         countArray(next, 'bodyweight') > countArray(prev, 'bodyweight')
}

export { hasData }
