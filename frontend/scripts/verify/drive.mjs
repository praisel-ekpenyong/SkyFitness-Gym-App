#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { CDN_GIF_BASE, CDN_IMG_BASE } from '../../src/lib/media-cdn.ts'

const FRONTEND = resolve(import.meta.dirname, '../..')
const { buildSeed, findBrowser, freezeClock, parseArgs, seedStorage } = await import(pathToFileURL(join(FRONTEND, 'scripts/review/lib.mjs')).href)
const { chromium, expect } = createRequire(join(FRONTEND, 'package.json'))('@playwright/test')

const VDIR = join(FRONTEND, '.tmp/verify')
const { flags, rest } = parseArgs()
const instancePath = join(VDIR, 'instance.json')
if (!existsSync(instancePath)) { console.error(`no instance: run ${join(import.meta.dirname, 'sky-verify')} launch`); process.exit(2) }
const instance = JSON.parse(readFileSync(instancePath, 'utf8'))
const base = instance.base
const today = flags.today || '2026-11-09'
const VP = { phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, desktop: { viewport: { width: 1440, height: 900 } } }
const vp = flags.vp || 'phone'
if (!VP[vp]) throw new Error(`unknown --vp=${vp}; use ${Object.keys(VP).join(', ')}`)

function executablePath() {
  try { return findBrowser(flags) } catch { return undefined }
}

const browser = await chromium.launch({ executablePath: executablePath(), headless: !flags.headed })
const errors = []

const STAND_IN_PHOTO = {
  contentType: 'image/svg+xml',
  headers: { 'access-control-allow-origin': '*' },
  body: '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><rect width="180" height="180" fill="#8a8f98"/></svg>',
}
/** @type {(route: import('@playwright/test').Route) => Promise<void>} */
const sendStandIn = route => route.fulfill(STAND_IN_PHOTO)

async function newPage(seed, serviceWorkers = 'block') {
  const context = await browser.newContext({ ...VP[vp], reducedMotion: 'reduce', serviceWorkers, timezoneId: 'UTC', acceptDownloads: true })
  for (const photos of [CDN_IMG_BASE, CDN_GIF_BASE]) await context.route(photos + '**', sendStandIn)
  if (seed) await seedStorage(context, seed)
  await freezeClock(context, today)
  const page = await context.newPage()
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`))
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(`console: ${m.text()}`) })
  page.setDefaultTimeout(8000)
  return { context, page }
}

if (flags['boot-check']) {
  const { page } = await newPage(null)
  try {
    await page.goto(base + '#/home')
    await page.getByRole('navigation').first().waitFor()
    if (errors.length) throw new Error(errors.join('; '))
    console.log(`${executablePath() ?? 'bundled Chromium'} ${browser.version()}`)
  } catch (e) { console.error(String(e)); process.exitCode = 1 }
  await browser.close()
  process.exit()
}

const journeyPath = rest[0] && resolve(rest[0])
if (!journeyPath || !existsSync(journeyPath)) { console.error('usage: drive.mjs <journey.mjs> [--seed=demo|empty|<file>] [--vp=phone|desktop] [--run=<id>]'); process.exit(2) }
const name = basename(journeyPath).replace(/\.m?js$/, '')
const mod = await import(pathToFileURL(journeyPath).href)
const seedArg = flags.seed || mod.seed || 'demo'
const seed = seedArg === 'empty'
  ? null
  : seedArg === 'demo'
    ? buildSeed({ today })
    : typeof seedArg === 'string'
      ? JSON.parse(readFileSync(seedArg, 'utf8'))
      : seedArg
const run = flags.run || new Date().toISOString().replace(/[:.]/g, '-')
const out = join(VDIR, 'runs', run, name)
if (existsSync(out)) { console.error(`${out} exists: evidence is never overwritten; pick another --run`); process.exit(2) }
mkdirSync(out, { recursive: true })

const { context, page } = await newPage(seed, mod.serviceWorkers)
const steps = []
let n = 0
const tag = label => `${String(++n).padStart(2, '0')}-${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`

async function capture(file) {
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(out, file + '.png') })
  writeFileSync(join(out, file + '.aria.yml'), await page.locator('body').ariaSnapshot())
}

async function step(label, fn) {
  const file = tag(label)
  console.log(`step ${file}`)
  try { await fn() } catch (e) {
    await capture(file + '-FAILED').catch(() => {})
    steps.push({ step: file, ok: false, error: String(e).slice(0, 500) })
    throw e
  }
  await capture(file)
  steps.push({ step: file, ok: true, url: page.url() })
}

async function state(label) {
  const file = tag('state-' + label)
  let snap
  for (let i = 0; i < 30; i++) {
    snap = await page.evaluate(async () => {
      const local = JSON.parse(localStorage.getItem('gym_state_v1') || 'null')
      const idb = await new Promise(res => {
        const r = indexedDB.open('sky-state', 1)
        r.onupgradeneeded = () => r.result.createObjectStore('state')
        r.onerror = () => res(null)
        r.onsuccess = () => { const g = r.result.transaction('state').objectStore('state').get('state'); g.onsuccess = () => res(g.result || null); g.onerror = () => res(null) }
      })
      return { local, idb }
    })
    if (snap.local && snap.idb && snap.local._ts === snap.idb._ts) break
    await page.waitForTimeout(200)
  }
  snap.storesAgree = !!(snap.local && snap.idb && snap.local._ts === snap.idb._ts)
  writeFileSync(join(out, file + '.json'), JSON.stringify(snap, null, 2))
  console.log(`state ${file} (stores agree: ${snap.storesAgree})`)
  return snap
}

async function check(label, fn) {
  const file = tag('check-' + label)
  try { await fn(); steps.push({ check: file, ok: true }); console.log(`check ${file} ok`) } catch (e) {
    await capture(file + '-FAILED').catch(() => {})
    steps.push({ check: file, ok: false, error: String(e).slice(0, 500) })
    console.log(`check ${file} FAILED`)
  }
}

const go = async hash => { await page.goto(base + '#' + hash); await page.locator('h1, h2').first().waitFor() }
const note = msg => { console.log('note ' + msg); steps.push({ note: msg }) }

let result = 'pass', failure
try {
  await mod.default({ page, context, base, go, step, check, state, expect, note, seed, today, out })
  const failed = steps.filter(s => s.check && !s.ok).map(s => s.check)
  if (failed.length) { result = 'fail'; failure = 'failed checks: ' + failed.join(', ') }
  if (errors.length) { result = 'fail'; failure = [failure, 'page errors: ' + errors.join('; ')].filter(Boolean).join('; ') }
} catch (e) { result = 'fail'; failure = String(e).slice(0, 1000) }

writeFileSync(join(out, 'run.json'), JSON.stringify({ journey: name, journeyPath, result, failure, seed: seedArg, vp, today, base, build: instance.built, steps, errors }, null, 2))
await context.close(); await browser.close()
console.log(`${result.toUpperCase()} ${name}${failure ? ': ' + failure.replace(/\s+/g, ' ') : ''}\nevidence: ${out}`)
process.exit(result === 'pass' ? 0 : 1)
