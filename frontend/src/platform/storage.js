
import { DAY_MS } from '../lib/dates.ts'

/** @typedef {import('../lib/types.ts').Profile} Profile */
/** @typedef {{ id: string, rank: number, read: () => any, write: (snapshot: any) => any }} Sink */

const LOCAL_KEY = 'gym_state_v1'

/** @returns {Object|null} */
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

/** @returns {Promise<Object|null>} */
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
 * @param {Profile} snapshot
 * @returns {Promise<void>}
 */
async function idbSave(snapshot) {
  const db = await openDB()
  if (!db) throw new Error('IndexedDB unavailable')
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(snapshot, KEY)
    tx.oncomplete = resolve
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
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

const DEFAULT_RANK = 0

/**
 * @param {any} snapshot
 * @param {number} rank
 * @returns {{ snapshot: any, ts: number, rank: number } | null }
 */
function copyOf(snapshot, rank) {
  if (snapshot == null) return null
  return { snapshot, ts: Number(snapshot._ts) || 0, rank }
}

/**
 * @param {{ ts: number, rank: number }} candidate
 * @param {{ ts: number, rank: number }} current
 */
function isNewer(candidate, current) {
  return candidate.ts > current.ts || (candidate.ts === current.ts && candidate.rank > current.rank)
}

/**
 * @param {Sink} sink
 * @returns {Promise<any>}
 */
async function readSink(sink) {
  try { return await sink.read() } catch (e) { return null }
}

/**
 * @param {{ sinks?: Sink[], localWrite?: (key: string, value: string) => void }} [options]
 * @returns {{ save: (snapshot: Profile) => boolean, load: (args: { running: any, overlay: (stored: any) => any }) => Promise<{ state: any, missing: Sink[] }>, flush: () => void, registerSink: (sink: Sink) => void, onSinkFailure: (handler: (sink: Sink, error: unknown) => void) => void }}
 */
export function createStorage({ sinks: initialSinks = [idbSink], localWrite = defaultLocalWrite } = {}) {
  const sinks = [...initialSinks]
  let tm = null
  let pending = null
  /** @type {((sink: Sink, error: unknown) => void) | null} */
  let sinkFailureHandler = null

  /**
   * @param {Sink} sink
   * @param {unknown} error
   */
  function notifySinkFailure(sink, error) {
    if (!sinkFailureHandler) return
    try { sinkFailureHandler(sink, error) } catch (e) { }
  }

  function writeToSink(sink, snapshot) {
    try {
      const r = sink.write(snapshot)
      if (r && typeof r.then === 'function') void r.catch(/** @param {unknown} e */ e => notifySinkFailure(sink, e))
    } catch (e) { notifySinkFailure(sink, e) }
  }

  function drain() {
    tm = null
    const snapshot = pending
    pending = null
    for (const sink of sinks) writeToSink(sink, snapshot)
  }

  return {
    registerSink(sink) {
      sinks.push(sink)
    },

    onSinkFailure(handler) {
      sinkFailureHandler = handler
    },

    /** @returns {void} */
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
     * @param {{ running: any, overlay: (stored: any) => any }} args
     * @returns {Promise<{ state: any, missing: Sink[] }>}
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
        copies.push(copyOf(snapshot, sink.rank ?? DEFAULT_RANK))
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

const PERSIST_ASKED_KEY = 'sky_persist_asked'

async function requestPersistenceOnce(manager) {
  try {
    if (localStorage.getItem(PERSIST_ASKED_KEY)) return
    localStorage.setItem(PERSIST_ASKED_KEY, '1')
  } catch (e) { return }
  let alreadyPersisted = false
  try { alreadyPersisted = (await manager.persisted()) === true } catch {}
  if (alreadyPersisted) return
  try { await manager.persist() } catch {}
}

/**
 * @param {(listener: (state: any, prev: any) => void) => () => void} subscribe
 * @param {StorageManager} [manager]
 * @param {(prev: any, next: any) => boolean} [hasKeptMore]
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
 * @param {number} lastExportTs
 * @param {number} now
 * @returns {boolean}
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
