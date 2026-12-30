// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backupDue, createStorage, onStorageSync } from './storage.ts'
import { importFile } from './import-file.ts'
import { createSheetHistory } from './sheet-history.ts'
import { planPrintHTML } from './plan-print-document.ts'
import { exercisesToWarm } from './media-warm.ts'
import { catalogueOf } from '../lib/catalogue.ts'
import { freshProfile } from '../lib/profile/index.ts'

let seed = 1
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647
const int = n => Math.floor(rnd() * n)
const pick = xs => xs[int(xs.length)]
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i))
const forAll = async (runs, property) => {
  for (let s = 1; s <= runs; s++) {
    seed = s * 7919
    try { await property() } catch (e) { throw new Error(`failed with seed ${s}`, { cause: e }) }
  }
}

beforeEach(() => localStorage.clear())
afterEach(() => vi.useRealTimers())

describe('storage', () => {
  it('load adopts the newest copy by _ts then rank, keeps a stamped running Profile on a tie, lists sinks with no copy, and says when one could not be read', () => forAll(3000, async () => {
    vi.useFakeTimers()
    localStorage.clear()
    const copy = tag => ({ tag, ...(rnd() < 0.85 ? { _ts: pick([0, 1, 2, 3, '4', 'junk']) } : {}) })
    const ts = c => Number(c._ts) || 0
    const local = rnd() < 0.7 ? copy('local') : null
    const raw = local ? JSON.stringify(local) : pick([null, '', '{broken'])
    if (raw !== null) localStorage.setItem('gym_state_v1', raw)
    const specs = many(int(4), i => ({ id: `s${i}`, rank: int(3), kind: pick(['ok', 'ok', 'ok', 'null', 'throws']), copy: copy(`s${i}`) }))
    const sinks = specs.map(s => ({ id: s.id, rank: s.rank, write: () => {}, read: async () => { if (s.kind === 'throws') throw new Error('x'); return s.kind === 'ok' ? s.copy : null } }))
    const running = copy('running')
    const loading = createStorage({ sinks }).load({ running: () => running, overlay: x => x })
    await vi.runAllTimersAsync()
    const out = await loading
    const candidates = [...(local ? [{ c: local, rank: 0 }] : []), ...specs.filter(s => s.kind === 'ok').map(s => ({ c: s.copy, rank: s.rank }))]
    const better = candidates.filter(k => !ts(running) || ts(k.c) > ts(running) || (ts(k.c) === ts(running) && k.rank > 0))
    const best = better.toSorted((a, b) => ts(b.c) - ts(a.c) || b.rank - a.rank)[0]
    expect(out.state).toEqual(best ? best.c : null)
    expect(out.missing.map(s => s.id)).toEqual(specs.filter(s => s.kind !== 'ok').map(s => s.id))
    expect(out.unreadable).toBe(raw === '{broken' || specs.some(s => s.kind === 'throws'))
  }))

  it('any run of saves and flushes leaves the last snapshot in localStorage and in every sink, denied or not', () => forAll(1500, async () => {
    vi.useFakeTimers()
    localStorage.clear()
    let deny = false
    const got = []
    let health = 'ok'
    const storage = createStorage({
      sinks: [{ id: 'a', rank: 0, read: () => null, write: s => { got.push(s) } }, { id: 'bad', rank: 0, read: () => null, write: async () => { throw new Error('no') } }],
      localWrite: (k, v) => { if (deny) throw new DOMException('quota exceeded', 'QuotaExceededError'); localStorage.setItem(k, v) },
    })
    storage.onHealthChange(h => { health = h })
    let last = null, stored = null
    const accepted = [], expected = []
    for (let i = 0, n = 1 + int(12); i < n; i++) {
      const op = pick(['save', 'save', 'save', 'flush', 'wait'])
      if (op === 'save') {
        deny = rnd() < 0.3
        last = { _ts: i, v: int(100) }
        accepted.push(storage.save(last))
        expected.push(!deny)
        if (!deny) stored = last
      } else if (op === 'flush') storage.flush()
      else await vi.advanceTimersByTimeAsync(int(1600))
    }
    await vi.advanceTimersByTimeAsync(800)
    expect(accepted).toEqual(expected)
    expect(got.at(-1) ?? null).toEqual(last)
    expect(JSON.parse(localStorage.getItem('gym_state_v1'))).toEqual(stored)
    expect(health).toBe(got.length ? 'degraded' : 'ok')
    vi.useRealTimers()
  }))

  it('multi-tab sync never throws and only passes on parsed objects', () => forAll(3000, () => {
    const seen = []
    const stop = onStorageSync(x => seen.push(x))
    const value = pick(['', null, '1', '"a"', 'null', 'true', '{', '{"_ts":1}', '[1]', String.fromCharCode(...many(int(12), () => 32 + int(90)))])
    const key = pick(['gym_state_v1', 'gym_state_v1', 'other'])
    window.dispatchEvent(new StorageEvent('storage', { key, newValue: value }))
    stop()
    let parsed
    try { parsed = JSON.parse(value) } catch {}
    expect(seen).toEqual(key === 'gym_state_v1' && value && parsed && typeof parsed === 'object' ? [parsed] : [])
  }))

  it('backupDue is true exactly when never exported or older than 14 days', () => forAll(3000, () => {
    const now = 1_700_000_000_000 + int(1e9)
    const last = pick([0, now - int(3e9), now - 14 * 864e5, now - 14 * 864e5 - 1])
    expect(backupDue(last, now)).toBe(!last || now - last > 14 * 864e5)
  }))
})

describe('importFile', () => {
  const chunked = bytes => ({
    size: bytes.length,
    stream: () => new ReadableStream({ start(c) { for (let i = 0; i < bytes.length;) { const n = 1 + int(pick([1, 7, 64, 5000])); c.enqueue(bytes.slice(i, i + n)); i += n } c.close() } }),
  })
  const day = i => `2026-0${1 + (i % 9)}-${String(1 + (i % 28)).padStart(2, '0')}`
  const xml = days => `${pick(['', '  \n', '\uFEFF'])}<?xml version="1.0"?><HealthData>${days.map(d => `<Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Sc\u00e9 ☃" unit="kg" startDate="${d} 08:00:00 +0000" value="${50 + int(60)}.5"/>`).join('')}</HealthData>`
  const csv = days => `Date,Weight (kg)\n${days.map(d => `${d},${50 + int(60)}`).join('\n')}`

  it('gives the same result however the file is split into chunks, stream or slice', () => forAll(600, async () => {
    const days = many(1 + int(8), day)
    const bytes = new TextEncoder().encode(rnd() < 0.5 ? xml(days) : csv(days))
    const run = async file => { try { return { ok: await importFile(file, catalogueOf([])) } } catch (e) { return { error: e instanceof Error ? e.name : String(e) } } }
    const whole = await run({ size: bytes.length, stream: () => new ReadableStream({ start(c) { c.enqueue(bytes); c.close() } }) })
    expect(whole.ok).toMatchObject({ bodyweight: [...new Set(days)].toSorted().map(date => ({ date })) })
    expect(await run(chunked(bytes))).toEqual(whole)
    expect(await run({ size: bytes.length, slice: (a, b) => ({ arrayBuffer: async () => bytes.slice(a, b).buffer }) })).toEqual(whole)
  }))
})

describe('sheet history', () => {
  it('keeps history at least as deep as the open sheets and returns to the start once all close', () => forAll(4000, async () => {
    vi.useFakeTimers()
    let sheets = [], changed, pop, gate, depth = 0, minDepth = 0, next = 0
    const pops = []
    const dispose = createSheetHistory({
      sheets: { subscribe: f => { changed = f; return () => {} }, getSheets: () => sheets, closeSheet: id => { sheets = sheets.filter(s => s.id !== id); changed(sheets) } },
      history: { href: () => '#/a', push: () => depth++, rewind: n => pops.push(n), onPop: f => { pop = f; return () => {} } },
      back: { install: () => () => {} },
      nav: { install: f => { gate = f; return () => {} } },
    })
    const deliver = () => { if (!pops.length) return; depth -= pops.shift(); minDepth = Math.min(minDepth, depth); pop() }
    let asked = 0, ran = 0
    for (let i = 0, n = int(25); i < n; i++) {
      const op = pick(['open', 'open', 'close', 'browserBack', 'deliver', 'nav'])
      if (op === 'open') { sheets = [...sheets, { id: `${next++}`, locked: false }]; changed(sheets) }
      else if (op === 'close' && sheets.length) { const id = pick(sheets).id; sheets = sheets.filter(s => s.id !== id); changed(sheets) }
      else if (op === 'browserBack' && depth > 0 && !pops.length) { depth--; pop() }
      else if (op === 'deliver') deliver()
      else if (op === 'nav') { asked++; gate(() => ran++) }
    }
    while (pops.length) deliver()
    expect(depth).toBeGreaterThanOrEqual(sheets.length)
    while (sheets.length) { sheets = sheets.slice(0, -1); changed(sheets); while (pops.length) deliver() }
    await vi.advanceTimersByTimeAsync(2000)
    while (pops.length) deliver()
    expect(depth).toBe(0)
    expect(minDepth).toBeGreaterThanOrEqual(0)
    expect(ran).toBe(asked)
    dispose()
    vi.useRealTimers()
  }))
})

describe('print and art warming', () => {
  it('printed plan never lets a name or owner inject markup', () => forAll(300, () => {
    const hostile = () => `<img q${int(1e6)} src=x onerror="a('&')">`
    const names = many(1 + int(3), hostile)
    const S = { ...freshProfile(), routines: names.map((name, i) => ({ id: `r${i}`, name, icon: 'x', ex: many(1 + int(2), () => ({ id: '0025', sets: 3, reps: 5 })) })), week: { 1: 'r0' } }
    const owner = hostile()
    const page = new DOMParser().parseFromString(planPrintHTML(S, owner), 'text/html')
    const shown = text => page.body.textContent.split(text).length - 1
    expect(page.querySelectorAll('img')).toHaveLength(0)
    expect([...page.querySelectorAll('h2')].map(h => h.textContent)).toEqual(names)
    expect(shown(names[0])).toBe(2)
    expect(shown(owner)).toBe(1)
  }))

  it('warmed ids are unique, within the cap, and start with the workout in progress', () => forAll(1500, () => {
    const id = () => pick(['', 'a', 'b', 'c', 'd', 'e', 'f'])
    const ex = () => many(int(6), () => ({ id: id() }))
    const routines = many(int(4), i => ({ id: `r${i}`, ex: ex() }))
    const week = Object.fromEntries(many(int(7), () => [int(7), `r${int(4)}`]))
    const active = rnd() < 0.5 ? { entries: ex() } : null
    const cap = int(8)
    const out = exercisesToWarm({ routines, week, dayPlan: {}, active }, '2026-11-09', cap)
    expect(new Set(out).size).toBe(out.length)
    expect(out.length).toBeLessThanOrEqual(cap)
    expect(out).not.toContain('')
    const first = [...new Set((active?.entries ?? []).map(e => e.id).filter(Boolean))].slice(0, cap)
    expect(out.slice(0, first.length)).toEqual(first)
  }))
})

describe('sheet history with a lost popstate', () => {
  it('still runs every held navigation once the wait times out', () => forAll(2000, async () => {
    vi.useFakeTimers()
    let sheets = [], changed, gate, next = 0, asked = 0, ran = 0
    const dispose = createSheetHistory({
      sheets: { subscribe: f => { changed = f; return () => {} }, getSheets: () => sheets, closeSheet: () => {} },
      history: { href: () => '#/a', push: () => {}, rewind: () => {}, onPop: () => () => {} },
      back: { install: () => () => {} },
      nav: { install: f => { gate = f; return () => {} } },
    })
    for (let i = 0, n = int(20); i < n; i++) {
      const op = pick(['open', 'close', 'nav'])
      if (op === 'open') { sheets = [...sheets, { id: `${next++}` }]; changed(sheets) }
      else if (op === 'close' && sheets.length) { sheets = sheets.slice(0, -1); changed(sheets) }
      else if (op === 'nav') { asked++; gate(() => ran++) }
    }
    await vi.advanceTimersByTimeAsync(500 * 25)
    expect(ran).toBe(asked)
    dispose()
    vi.useRealTimers()
  }))
})
