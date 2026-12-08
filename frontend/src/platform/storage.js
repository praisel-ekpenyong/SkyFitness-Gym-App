// iOS Safari evicts website data under storage pressure, so the log's only home can't be localStorage alone.

import { DAY_MS } from '../lib/dates.js'

/** @typedef {import('../lib/types.js').Profile} Profile */
/** @typedef {{ id: string, rank: number, read: () => any, write: (snapshot: any) => any }} Sink */

const LOCAL_KEY = 'gym_state_v1'

/**
 * Reads the last synchronously saved snapshot from localStorage.
 * @returns {Object|null} Parsed snapshot, or null when absent or unreadable.
 */
export function loadLocal() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY)
    return raw ? JSON.parse(raw) : null
  } catch (e) { return null }
}

const DB = 'sky-state'
const STORE = 'state'
const KEY = 'state'

let dbp = null

function openDB() {
  if (!('indexedDB' in globalThis)) return null
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    }).catch(() => { dbp = null; return null })
  }
  return dbp
}

/**
 * Reads the newest mirrored snapshot from IndexedDB for the boot race.
 * @returns {Promise<Object|null>} Stored snapshot, or null when missing, unavailable, or unreadable.
 */
async function idbLoad() {
  try {
    const db = await openDB()
    if (!db) return null
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE).objectStore(STORE).get(KEY)
      tx.onsuccess = () => resolve(tx.result || null)
      tx.onerror = () => resolve(null)
    })
  } catch (e) { return null }
}

/**
 * Writes a snapshot to the IndexedDB mirror without disturbing the localStorage copy.
 * @param {Profile} snapshot - Stamped state snapshot to mirror.
 * @returns {Promise<void>} Resolves once the mirror write completes; rejects when the write fails so a direct caller sees it.
 */
async function idbSave(snapshot) {
  const db = await openDB()
  if (!db) throw new Error('IndexedDB unavailable')
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(snapshot, KEY)
    tx.oncomplete = resolve
    tx.onerror = () => reject(tx.error)
  })
}

const idbSink = { id: 'idb', rank: 0, read: idbLoad, write: idbSave }

const DRAIN_MS = 800

const DENIED_MSGS = ['quota', 'exceeded', 'security', 'denied', 'blocked', 'not allowed', 'access is denied', 'permission']

function isStorageDenied(e) {
  if (!e) return false
  const name = e.name || ''
  const code = e.code
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014) return true
  if (name === 'SecurityError' || name === 'NotAllowedError' || code === 18 || code === 1000) return true
  if (typeof DOMException !== 'function' || !(e instanceof DOMException)) return false
  const msg = String(e.message || '').toLowerCase()
  return DENIED_MSGS.some(m => msg.includes(m))
}

const defaultLocalWrite = (key, value) => localStorage.setItem(key, value)

// Rank breaks a `_ts` tie. The evictable stores and the running Profile both rank 0, so the
// running copy keeps a tie; a sink that declares a higher rank (the native file) takes it.
const DEFAULT_RANK = 0

/** @param {any} snapshot @param {number} rank @returns {{ snapshot: any, ts: number, rank: number } | null }} */
function copyOf(snapshot, rank) {
  if (snapshot == null) return null
  return { snapshot, ts: Number(snapshot?._ts) || 0, rank }
}

/** @param {{ ts: number, rank: number }} candidate @param {{ ts: number, rank: number }} current */
function isNewer(candidate, current) {
  return candidate.ts > current.ts || (candidate.ts === current.ts && candidate.rank > current.rank)
}

/** @param {Sink} sink @returns {Promise<any>} */
async function readSink(sink) {
  try { return await sink.read() } catch (e) { return null }
}

/**
 * Builds one storage: the sinks, the debounced drain, and the boot read over localStorage and every sink.
 * The app makes one; a test makes its own so no state is shared.
 * @param {{ sinks?: Sink[], localWrite?: (key: string, value: string) => void }} [options] - Mirrors to write and read (default: IndexedDB) and the localStorage write (default: localStorage.setItem). `localWrite` is a seam because a happy-dom `localStorage` cannot be stubbed reliably, so tests inject a denying write here.
 * @returns {{ save: (snapshot: Profile) => boolean, load: (args: { running: any, overlay: (stored: any) => any }) => Promise<{ state: any, missing: Sink[] }>, flush: () => void, registerSink: (sink: Sink) => void }} The storage's interface.
 */
export function createStorage({ sinks: initialSinks = [idbSink], localWrite = defaultLocalWrite } = {}) {
  const sinks = [...initialSinks]
  let tm = null
  let pending = null

  function writeToSink(sink, snapshot) {
    try {
      const r = sink.write(snapshot)
      if (r && typeof r.then === 'function') void r.catch(() => {})
    } catch (e) { /* a failed mirror write is best effort; the app's blocked flag comes from save() */ }
  }

  function drain() {
    tm = null
    const snapshot = pending
    pending = null
    if (snapshot) for (const sink of sinks) {
      writeToSink(sink, snapshot)
    }
  }

  return {
    registerSink(sink) {
      sinks.push(sink)
    },

    /**
     * Writes the pending snapshot to every mirror immediately instead of waiting for the debounce.
     * @returns {void} Nothing; a no-op when nothing is pending.
     */
    flush() {
      if (tm == null) return
      clearTimeout(tm)
      drain()
    },

    save(snapshot) {
      let blocked = false
      try {
        localWrite(LOCAL_KEY, JSON.stringify(snapshot))
      } catch (e) {
        if (!isStorageDenied(e)) throw e
        blocked = true
      }
      clearTimeout(tm)
      pending = { ...snapshot }
      tm = setTimeout(drain, DRAIN_MS)
      return !blocked
    },

    /**
     * Reads localStorage plus every sink's read half and picks the newest copy by `_ts`, then by
     * rank. The running Profile keeps a tie unless a candidate ranks above it. A read that throws
     * is "no copy": boot proceeds and the sink is reported missing for the store to seed.
     * @param {{ running: any, overlay: (stored: any) => any }} args - The running Profile and the store's admission overlay.
     * @returns {Promise<{ state: any, missing: Sink[] }>} The admitted copy when one won, and the sinks that held no copy.
     */
    async load({ running, overlay }) {
      const copies = []
      const local = copyOf(loadLocal(), DEFAULT_RANK)
      if (local) copies.push(local)

      const stored = await Promise.all(sinks.map(readSink))
      const missing = []
      stored.forEach((snapshot, i) => {
        const sink = sinks[i]
        if (snapshot == null) { missing.push(sink); return }
        const copy = copyOf(snapshot, sink.rank ?? DEFAULT_RANK)
        if (copy) copies.push(copy)
      })

      const runningCopy = copyOf(running, DEFAULT_RANK)
      let winner = runningCopy
      for (const copy of copies) {
        if (!winner || isNewer(copy, winner)) winner = copy
      }

      const state = winner && winner !== runningCopy ? overlay(winner.snapshot) : null
      return { state, missing }
    },
  }
}

/**
 * Asks the browser to keep this origin's storage out of eviction; never throws.
 * @param {StorageManager} [manager] - Defaults to navigator.storage; tests inject a fake.
 * @returns {Promise<boolean>} True when the browser granted persistence.
 */
async function requestPersistence(manager = globalThis.navigator?.storage) {
  if (typeof manager?.persist !== 'function') return false
  try { return (await manager.persist()) === true } catch (e) { return false }
}

// Firefox prompts on every persist() call until the lifter ticks "Remember", so Sky asks once per device (ADR 0004).
const PERSIST_ASKED_KEY = 'sky_persist_asked'

async function requestPersistenceOnce(manager) {
  try {
    if (localStorage.getItem(PERSIST_ASKED_KEY)) return
    localStorage.setItem(PERSIST_ASKED_KEY, '1')
  } catch (e) { return }
  let alreadyPersisted = false
  try { alreadyPersisted = (await manager.persisted?.()) === true } catch { alreadyPersisted = false }
  if (alreadyPersisted) return
  await requestPersistence(manager)
}

/**
 * Requests persistent storage after the first change that adds user data, at most once per device.
 * @param {(listener: (state: any, prev: any) => void) => () => void} subscribe - The store's subscribe.
 * @param {StorageManager} [manager] - navigator.storage; without persist() nothing is watched.
 * @param {(prev: any, next: any) => boolean} [hasKeptMore] - Predicate telling whether the change kept user data.
 */
export function persistOnFirstKeep(subscribe, manager, hasKeptMore) {
  if (typeof manager?.persist !== 'function' || typeof hasKeptMore !== 'function') return
  const stop = subscribe((state, prev) => {
    if (!hasKeptMore(prev, state)) return
    stop()
    requestPersistenceOnce(manager)
  })
}

const BACKUP_NAG_MS = 14 * DAY_MS

/**
 * Tells callers whether the backup reminder should show now.
 * @param {number} lastExportTs - Millisecond timestamp of the last successful export; missing means never backed up.
 * @param {number} now - Current millisecond timestamp the caller supplies.
 * @returns {boolean} True when never exported or the last export is older than two weeks; false otherwise, including future stamps.
 */
export function backupDue(lastExportTs, now) {
  return !lastExportTs || now - lastExportTs > BACKUP_NAG_MS
}

export function onStorageSync(callback) {
  if (typeof window === 'undefined' || !window.addEventListener) return () => {}
  const listener = ev => {
    if (ev.key !== LOCAL_KEY || !ev.newValue) return
    try {
      const incoming = JSON.parse(ev.newValue)
      if (incoming && typeof incoming === 'object') {
        callback(incoming)
      }
    } catch {}
  }
  window.addEventListener('storage', listener)
  return () => window.removeEventListener('storage', listener)
}
