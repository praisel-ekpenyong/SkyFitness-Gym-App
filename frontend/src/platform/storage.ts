
import { DAY_MS, parseDay } from '../lib/dates.ts'
import { profileText } from '../lib/profile/text.ts'
import { isDayKey } from '../lib/schedule.ts'
import type { Profile } from '../lib/types.ts'

interface Sink {
  id: string
  rank: number
  read: () => unknown
  write: (snapshot: Profile) => unknown
}

interface Copy { snapshot: unknown, ts: number, rank: number }

interface LoadArgs<T> { running: () => unknown, overlay: (stored: unknown) => T }

interface CopyState { durable: boolean, failing: boolean, started: number, settled: number }

export type StorageHealth = 'ok' | 'degraded' | 'at-risk'

interface AppStorage {
  save: (snapshot: Profile) => boolean
  load: <T>(args: LoadArgs<T>) => Promise<{ state: T | null, missing: Sink[] }>
  flush: () => void
  registerSink: (sink: Sink) => void
  onHealthChange: (handler: (health: StorageHealth) => void) => void
}

type StorageFailure = { name?: string, code?: number, message?: unknown } | null | undefined

const LOCAL_KEY = 'gym_state_v1'

export function loadLocal(): unknown {
  try {
    const raw = localStorage.getItem(LOCAL_KEY)
    return raw ? JSON.parse(raw) : null
  } catch (e) { return null }
}

const DB = 'sky-state'
const STORE = 'state'
const KEY = 'state'

let dbp: Promise<IDBDatabase | null> | null = null

function openDB() {
  if (!('indexedDB' in globalThis)) return null
  if (!dbp) {
    dbp = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    }).catch(() => { dbp = null; return null })
  }
  return dbp
}

async function idbLoad(): Promise<unknown> {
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

async function idbSave(snapshot: Profile): Promise<void> {
  const db = await openDB()
  if (!db) throw new Error('IndexedDB unavailable')
  await new Promise<unknown>((resolve, reject) => {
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

function isStorageDenied(e: StorageFailure) {
  if (!e) return false
  const name = e.name || ''
  const code = e.code
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014) return true
  if (name === 'SecurityError' || name === 'NotAllowedError' || code === 18 || code === 1000) return true
  if (typeof DOMException !== 'function' || !(e instanceof DOMException)) return false
  const msg = String(e.message || '').toLowerCase()
  return DENIED_MSGS.some(m => msg.includes(m))
}

const defaultLocalWrite = (key: string, value: string) => localStorage.setItem(key, value)

const DEFAULT_RANK = 0

function copyOf(snapshot: NonNullable<unknown>, rank: number): Copy
function copyOf(snapshot: unknown, rank: number): Copy | null
function copyOf(snapshot: unknown, rank: number): Copy | null {
  if (snapshot == null) return null
  return { snapshot, ts: Number((snapshot as { _ts?: unknown })._ts) || 0, rank }
}

function isNewer(candidate: Copy, current: Copy) {
  return candidate.ts > current.ts || (candidate.ts === current.ts && candidate.rank > current.rank)
}

const newCopyState = (rank: number): CopyState => ({ durable: rank > DEFAULT_RANK, failing: false, started: 0, settled: 0 })

function healthOf(copies: CopyState[]): StorageHealth {
  if (!copies.some(c => c.failing)) return 'ok'
  const durable = copies.filter(c => c.durable)
  const decisive = durable.length ? durable : copies
  return decisive.every(c => c.failing) ? 'at-risk' : 'degraded'
}

async function readSink(sink: Sink): Promise<unknown> {
  try { return await sink.read() } catch (e) { return null }
}

export function createStorage({ sinks: initialSinks = [idbSink], localWrite = defaultLocalWrite }: {
  sinks?: Sink[]
  localWrite?: (key: string, value: string) => void
} = {}): AppStorage {
  const sinks = [...initialSinks]
  let tm: ReturnType<typeof setTimeout> | null = null
  let pending: Profile | null = null
  const local = newCopyState(DEFAULT_RANK)
  const mirrors = sinks.map(sink => newCopyState(sink.rank))
  let health: StorageHealth = 'ok'
  let healthHandler: ((health: StorageHealth) => void) | null = null

  function settle(copy: CopyState, write: number, failing: boolean) {
    if (write < copy.settled) return
    copy.settled = write
    copy.failing = failing
    const next = healthOf([local, ...mirrors])
    if (next === health) return
    health = next
    try { healthHandler?.(health) } catch (e) { }
  }

  function writeToSink(sink: Sink, copy: CopyState, snapshot: Profile) {
    const write = ++copy.started
    try {
      const r = sink.write(snapshot) as Promise<unknown> | undefined
      if (r && typeof r.then === 'function') void r.then(() => settle(copy, write, false), () => settle(copy, write, true))
      else settle(copy, write, false)
    } catch (e) { settle(copy, write, true) }
  }

  function drain() {
    tm = null
    const snapshot = pending as Profile
    pending = null
    sinks.forEach((sink, i) => writeToSink(sink, mirrors[i], snapshot))
  }

  return {
    registerSink(sink: Sink) {
      sinks.push(sink)
      mirrors.push(newCopyState(sink.rank))
    },

    onHealthChange(handler: (health: StorageHealth) => void) {
      healthHandler = handler
    },

    flush(): void {
      if (tm == null) return
      clearTimeout(tm as number | undefined)
      drain()
    },

    save(snapshot: Profile) {
      clearTimeout(tm as number | undefined)
      pending = { ...snapshot }
      tm = setTimeout(drain, DRAIN_MS)
      const write = ++local.started
      try {
        localWrite(LOCAL_KEY, profileText(snapshot))
      } catch (e) {
        settle(local, write, true)
        if (!isStorageDenied(e as StorageFailure)) throw e
        return false
      }
      settle(local, write, false)
      return true
    },

    async load<T>({ running, overlay }: LoadArgs<T>): Promise<{ state: T | null, missing: Sink[] }> {
      const stored = await Promise.all(sinks.map(readSink))

      const copies: Copy[] = []
      const local = copyOf(loadLocal(), DEFAULT_RANK)
      if (local) copies.push(local)
      const missing: Sink[] = []
      stored.forEach((snapshot, i) => {
        const sink = sinks[i]
        if (snapshot == null) { missing.push(sink); return }
        copies.push(copyOf(snapshot, sink.rank ?? DEFAULT_RANK))
      })

      const runningCopy = copyOf(running(), DEFAULT_RANK)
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

async function requestPersistenceOnce(manager: StorageManager) {
  try {
    if (localStorage.getItem(PERSIST_ASKED_KEY)) return
    localStorage.setItem(PERSIST_ASKED_KEY, '1')
  } catch (e) { return }
  let alreadyPersisted = false
  try { alreadyPersisted = (await manager.persisted()) === true } catch {}
  if (alreadyPersisted) return
  try { await manager.persist() } catch {}
}

export function persistOnFirstKeep<T>(
  subscribe: (listener: (state: T, prev: T) => void) => () => void,
  manager?: StorageManager,
  hasKeptMore?: (prev: T, next: T) => boolean,
) {
  if (typeof manager?.persist !== 'function' || typeof hasKeptMore !== 'function') return
  const stop = subscribe((state, prev) => {
    if (!hasKeptMore(prev, state)) return
    stop()
    requestPersistenceOnce(manager)
  })
}

const BACKUP_NAG_MS = 14 * DAY_MS

export function backupDue(lastExport: number | string | null, now: number): boolean {
  if (!lastExport) return true
  const exported = isDayKey(lastExport) ? parseDay(lastExport) : new Date(lastExport)
  return now - exported.getTime() > BACKUP_NAG_MS
}

export function onStorageSync(callback: (incoming: object) => void) {
  if (typeof window === 'undefined' || !window.addEventListener) return () => {}
  const listener = (ev: StorageEvent) => {
    if (ev.key !== LOCAL_KEY || !ev.newValue) return
    try {
      const incoming: unknown = JSON.parse(ev.newValue)
      if (incoming && typeof incoming === 'object') {
        callback(incoming)
      }
    } catch {}
  }
  window.addEventListener('storage', listener)
  return () => window.removeEventListener('storage', listener)
}
