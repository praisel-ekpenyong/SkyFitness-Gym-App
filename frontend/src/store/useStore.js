
import { create } from 'zustand'
import { produce, setAutoFreeze } from 'immer'
import { localTZ } from '../lib/dates.js'
import { MOBILE, syncReminder } from '../platform/mobile.js'
import { SEED_PLAN } from '../lib/env.js'
import { seedPlanInto } from '../lib/plans/seed.js'
import { createStorage, loadLocal, onStorageSync } from '../platform/storage.js'
import { normalizeState, freshProfile, isNewerProfile, NewerProfileError, toStoredProfile } from '../lib/profile/index.js'
import { act } from '../lib/active-workout.js'
import { actRoutine } from '../lib/routines.js'
import { runEffects, stopTimers } from './effects.js'

/** @typedef {import('../lib/active-workout.js').ActiveCommand} ActiveCommand */

// Auto-freeze is on in tests only. There it turns any mutation of a frozen state (a Component
// editing a store node, a command returning a draft node) into a thrown error. In the app it
// stays off: freezing deep-walks every produced state on every write, and the state is
// persisted and re-hydrated constantly, so the cost buys nothing a test run has not caught.
setAutoFreeze(import.meta.env.MODE === 'test')

/** @param {unknown} raw */
const normalizeAtEdge = raw => normalizeState(raw, Date.now())

const stamp = S => ({ ...S, _ts: Date.now() })

function loadState(raw = loadLocal()) {
  if (isNewerProfile(raw)) return { S: freshProfile(), newerProfile: true }
  return { S: normalizeAtEdge(raw), newerProfile: false }
}

const hasData = st => !!((st.workouts || []).length || (st.routines || []).length || (st.bodyweight || []).length)

/** The app's storage. */
export const appStorage = createStorage()

/**
 * Builds a store over one storage. The app uses the default instance, `useStore`; a test builds its own pair.
 * @param {ReturnType<typeof import('../platform/storage.js').createStorage>} [storage] - Where the store saves, loads and flushes.
 */
export const createStore = (storage = appStorage) => create((set, get) => {
  const initial = loadState()

  const persist = S => {
    if (get().newerProfile) return
    let blocked = false
    try {
      blocked = storage.save(toStoredProfile(S)) === false
    } catch (e) {
      set({ S, storageBlocked: true })
      throw e
    }
    set({ S, storageBlocked: blocked })
  }

  onStorageSync(incoming => {
    if (isNewerProfile(incoming)) { set({ newerProfile: true }); return }
    const current = get().S
    const incomingTs = Number(incoming?._ts) || 0
    const currentTs = Number(current?._ts) || 0
    if (incomingTs > currentTs) {
      const next = normalizeAtEdge(incoming)
      if (current.active && current.active.id !== next.active?.id) stopTimers()
      set({ S: next })
    }
  })

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return
    storage.flush()
  })

  return {
    S: initial.S,
    ready: false,
    storageBlocked: false,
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
     * @param {(command: ActiveCommand) => unknown} [send] - The view's sender, for effects that send a command back.
     */
    act(command, send) {
      let res = null
      get().update(s => { res = act(s, command) })
      runEffects(res.effects, () => get().S, send)
      return res
    },
    actRoutine(command) {
      let res = { ok: false }
      get().update(s => { res = actRoutine(s, command) })
      return res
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
        S = { ...S, reminder: { ...S.reminder, tz } }
      }
      // A sink that boot found empty is seeded through the store's one save edge, so the admitted
      // Profile reaches it in its stored form. Keep its `_ts`; a legacy Profile with none gets one,
      // so the durable copy can still win a boot if localStorage is evicted before the next save.
      if (S !== get().S) persist(stamp(S))
      else if (missing.length > 0) persist(S._ts ? S : stamp(S))
      set({ ready: true })
    }
  }
})

export const useStore = createStore()

const countArray = (obj, key) => {
  const S = obj?.S ?? obj
  return Array.isArray(S?.[key]) ? S[key].length : 0
}

/**
 * Returns true when `next` has more finished Workouts or Weigh-ins than `prev`.
 * Accepts either store slices ({ S }) or raw profile states.
 */
export function hasKeptMore(prev, next) {
  return countArray(next, 'workouts') > countArray(prev, 'workouts') ||
         countArray(next, 'bodyweight') > countArray(prev, 'bodyweight')
}

/**
 * Sends an Active workout command to the store, checked against its own member of ActiveCommand.
 * The store itself is not typed yet, so senders call this rather than `useStore.getState().act`.
 * @param {ActiveCommand} command
 * @param {(command: ActiveCommand) => unknown} [send] - The view's sender, for effects that send a command back.
 */
export const actActive = (command, send) => useStore.getState().act(command, send)

export { hasData }
