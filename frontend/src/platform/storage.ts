
import { isRecord } from '../lib/profile/plain.ts'
import { DAY_MS, parseDay, isoOf } from '../lib/dates.ts'
import { profileText } from '../lib/profile/text.ts'
import { isDayKey } from '../lib/schedule.ts'
import type { HoldRef } from '../lib/active-sets.ts'
import type { Profile } from '../lib/types.ts'

interface Sink {
  id: string
  rank: number
  read: () => unknown
  write: (snapshot: Profile) => unknown
}

interface Copy { snapshot: unknown, ts: number, rank: number }

interface LoadArgs<T> { running: () => unknown, overlay: (stored: unknown) => T }

interface Loaded<T> { state: T | null, openedAt: number, missing: Sink[], unreadable: boolean }

interface Queued { snapshot: Profile, write: number }

interface CopyState { durable: boolean, failing: boolean, started: number, settled: number, unread: boolean, queued: Queued | null }

export type StorageHealth = 'ok' | 'degraded' | 'at-risk'

interface AppStorage {
  save: (snapshot: Profile) => boolean
  load: <T>(args: LoadArgs<T>) => Promise<Loaded<T>>
  flush: () => void
  registerSink: (sink: Sink) => void
  onLateRead: (handler: (stored: unknown) => boolean) => void
  replaceUnread: () => void
  onHealthChange: (handler: (health: StorageHealth) => void) => void
}

type StorageFailure = { name?: string, code?: number, message?: unknown } | null | undefined

const LOCAL_KEY = 'gym_state_v1'

interface Reading { snapshot: unknown, unreadable: boolean }

const NO_COPY: Reading = { snapshot: null, unreadable: false }

function localText(): string | null {
  try { return localStorage.getItem(LOCAL_KEY) } catch (e) { return null }
}

function readLocal(): Reading {
  const raw = localText()
  if (!raw) return NO_COPY
  try { return { snapshot: JSON.parse(raw), unreadable: false } } catch (e) { return { snapshot: null, unreadable: true } }
}

export const loadLocal = (): unknown => readLocal().snapshot

const isSecurityError = (e: unknown) => isRecord(e) && e.name === 'SecurityError'

function storageForbidden(openError: unknown): boolean {
  if (isSecurityError(openError)) return true
  try { localStorage.getItem(LOCAL_KEY) } catch (e) { return isSecurityError(e) }
  return false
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
    }).catch((e: unknown) => {
      dbp = null
      if (storageForbidden(e)) return null
      throw e
    })
  }
  return dbp
}

async function idbLoad(): Promise<unknown> {
  const db = await openDB()
  if (!db) return null
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE).objectStore(STORE).get(KEY)
      tx.onsuccess = () => resolve(tx.result || null)
      tx.onerror = () => reject(tx.error)
    })
  } catch (e) {
    dbp = null
    if (e instanceof Error && e.name === 'NotFoundError') return null
    throw e
  }
}

async function writableTransaction(mayReconnect = true): Promise<IDBTransaction> {
  const opening = openDB()
  const db = await opening
  if (!db) throw new Error('IndexedDB unavailable')
  try {
    return db.transaction(STORE, 'readwrite')
  } catch (e) {
    if (!mayReconnect || !(e instanceof Error) || e.name !== 'InvalidStateError') throw e
    if (dbp === opening) dbp = null
    return writableTransaction(false)
  }
}

async function idbSave(snapshot: Profile): Promise<void> {
  const tx = await writableTransaction()
  await new Promise<unknown>((resolve, reject) => {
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

const newCopyState = (rank: number): CopyState => ({ durable: rank > DEFAULT_RANK, failing: false, started: 0, settled: 0, unread: false, queued: null })

function healthOf(copies: CopyState[]): StorageHealth {
  if (!copies.some(c => c.failing)) return 'ok'
  const durable = copies.filter(c => c.durable)
  const decisive = durable.length ? durable : copies
  return decisive.every(c => c.failing) ? 'at-risk' : 'degraded'
}

const READ_AGAIN_MS = [150, 450]

async function readSink(sink: Sink, waits = READ_AGAIN_MS): Promise<Reading> {
  try { return { snapshot: await sink.read(), unreadable: false } } catch (e) {
    if (!waits.length) return { snapshot: null, unreadable: true }
    await new Promise(resolve => setTimeout(resolve, waits[0]))
    return readSink(sink, waits.slice(1))
  }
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
  let mayWriteOver: (stored: unknown) => boolean = () => false

  function settle(copy: CopyState, write: number, failing: boolean) {
    if (write < copy.settled) return
    copy.settled = write
    copy.failing = failing
    const next = healthOf([local, ...mirrors])
    if (next === health) return
    health = next
    try { healthHandler?.(health) } catch (e) { }
  }

  function put(sink: Sink, copy: CopyState, { snapshot, write }: Queued) {
    try {
      const r = sink.write(snapshot) as Promise<unknown> | undefined
      if (r && typeof r.then === 'function') void r.then(() => settle(copy, write, false), () => settle(copy, write, true))
      else settle(copy, write, false)
    } catch (e) { settle(copy, write, true) }
  }

  async function readThenPut(sink: Sink, copy: CopyState) {
    const { snapshot: found, unreadable } = await readSink(sink, [])
    const queued = copy.queued
    if (!queued) return
    copy.queued = null
    if (unreadable) return settle(copy, queued.write, true)
    try {
      if (found != null && !mayWriteOver(found)) return
    } catch (e) { return settle(copy, queued.write, true) }
    copy.unread = false
    put(sink, copy, queued)
  }

  function writeToSink(sink: Sink, copy: CopyState, snapshot: Profile) {
    const queued = { snapshot, write: ++copy.started }
    if (!copy.unread) return put(sink, copy, queued)
    const reading = copy.queued !== null
    copy.queued = queued
    if (!reading) void readThenPut(sink, copy)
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

    onLateRead(handler: (stored: unknown) => boolean) {
      mayWriteOver = handler
    },

    replaceUnread() {
      for (const copy of mirrors) {
        copy.unread = false
        copy.queued = null
      }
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

    async load<T>({ running, overlay }: LoadArgs<T>): Promise<Loaded<T>> {
      const stored = await Promise.all(sinks.map(sink => readSink(sink)))

      const copies: Copy[] = []
      const localReading = readLocal()
      const local = copyOf(localReading.snapshot, DEFAULT_RANK)
      if (local) copies.push(local)
      const missing: Sink[] = []
      stored.forEach(({ snapshot, unreadable }, i) => {
        const sink = sinks[i]
        mirrors[i].unread = unreadable
        if (unreadable) settle(mirrors[i], mirrors[i].started, true)
        if (snapshot == null) { missing.push(sink); return }
        copies.push(copyOf(snapshot, sink.rank ?? DEFAULT_RANK))
      })

      const runningCopy = copyOf(running(), DEFAULT_RANK)
      let winner = runningCopy?.ts ? runningCopy : null
      for (const copy of copies) {
        if (!winner || isNewer(copy, winner)) winner = copy
      }

      const state = winner && winner !== runningCopy ? overlay(winner.snapshot) : null
      return { state, openedAt: winner?.ts ?? 0, missing, unreadable: [localReading, ...stored].some(copy => copy.unreadable) }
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

export const backupInstant = (lastExport: number | string): Date =>
  isDayKey(lastExport) ? parseDay(lastExport) : new Date(lastExport)

export function backupDaysAgo(lastExport: number | string, now: number): number {
  const day = (at: Date) => parseDay(isoOf(at)).getTime()
  return Math.round((day(new Date(now)) - day(backupInstant(lastExport))) / DAY_MS)
}

export function backupDue(lastExport: number | string | null, now: number): boolean {
  if (!lastExport) return true
  return backupDaysAgo(lastExport, now) < 0 || now - backupInstant(lastExport).getTime() > BACKUP_NAG_MS
}

const BACKUP_SNOOZE_KEY = 'sky_backup_asked'

export function snoozeBackup(at: number | null): void {
  try {
    if (at === null) localStorage.removeItem(BACKUP_SNOOZE_KEY)
    else localStorage.setItem(BACKUP_SNOOZE_KEY, String(at))
  } catch {}
}

export function backupSnoozed(now: number): boolean {
  try {
    const asked = Number(localStorage.getItem(BACKUP_SNOOZE_KEY))
    return asked > 0 && asked <= now && now - asked < BACKUP_NAG_MS
  } catch { return false }
}

const INSTALL_ASKED_KEY = 'sky_install_asked'

export function keepInstallAsked(): void {
  try { localStorage.setItem(INSTALL_ASKED_KEY, '1') } catch {}
}

export function installAsked(): boolean {
  try { return localStorage.getItem(INSTALL_ASKED_KEY) !== null } catch { return false }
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

interface KeptRest { endsAt: number, total: number }

const KEPT_REST_KEY = 'sky_rest'

export function keepRest(rest: KeptRest | null): void {
  try {
    if (rest) localStorage.setItem(KEPT_REST_KEY, JSON.stringify({ endsAt: rest.endsAt, total: rest.total }))
    else localStorage.removeItem(KEPT_REST_KEY)
  } catch {}
}

export function keptRest(): KeptRest | null {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEPT_REST_KEY) ?? 'null')
    if (!isRecord(kept)) return null
    const { endsAt, total } = kept
    return typeof endsAt === 'number' && typeof total === 'number' && Number.isFinite(endsAt) && total > 0 ? { endsAt, total } : null
  } catch { return null }
}

interface KeptHold extends KeptRest { label: string, ref: HoldRef }

const KEPT_HOLD_KEY = 'sky_hold'

export function keepHold(hold: KeptHold | null): void {
  try {
    if (hold) localStorage.setItem(KEPT_HOLD_KEY, JSON.stringify(hold))
    else localStorage.removeItem(KEPT_HOLD_KEY)
  } catch {}
}

const isHoldRef = (ref: unknown): ref is HoldRef => isRecord(ref) && typeof ref.workout === 'string' && typeof ref.entryId === 'string'
  && typeof ref.layout === 'number' && typeof ref.entryIdx === 'number' && typeof ref.warm === 'boolean' && typeof ref.nth === 'number'

export function keptHold(): KeptHold | null {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEPT_HOLD_KEY) ?? 'null')
    if (!isRecord(kept) || !isHoldRef(kept.ref)) return null
    const { endsAt, total, label, ref } = kept
    return typeof endsAt === 'number' && Number.isFinite(endsAt) && typeof total === 'number' && total > 0 && typeof label === 'string' ? { endsAt, total, label, ref } : null
  } catch { return null }
}
