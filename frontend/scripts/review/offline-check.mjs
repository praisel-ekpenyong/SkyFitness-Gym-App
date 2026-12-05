// Asserts that Sky works offline and keeps what the lifter logs there.
// Builds dist/, serves it, then drives Chromium: load online, go offline, navigate every
// screen, log a workout set, and check the data survives reload, restart and a lost localStorage copy.
// Exit code 1 when any check fails. Run: npm run review:offline-check
import { execFileSync, spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { FRONTEND, buildSeed, config, freezeClock, parseArgs, seedStorage } from './lib.mjs'

const { chromium } = createRequire(join(FRONTEND, 'package.json'))('playwright')
const { flags } = parseArgs()
const cfg = config({ port: 4399, ...flags })
const base = `http://127.0.0.1:${cfg.port}/`
const profile = join(FRONTEND, '.tmp', 'offline-check', 'profile')
const seed = buildSeed({ today: cfg.today })
const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}

execFileSync('npx', ['vite', 'build'], { cwd: FRONTEND, stdio: 'inherit' })
const server = spawn(process.execPath, [join(FRONTEND, 'scripts/review/serve.mjs'), `--port=${cfg.port}`, '--dir=dist'], { stdio: 'inherit' })
await new Promise(r => setTimeout(r, 800))

rmSync(profile, { recursive: true, force: true })
const launch = () => chromium.launchPersistentContext(profile, { headless: true, viewport: { width: 390, height: 844 }, timezoneId: 'UTC' })

const pageErrors = []
const track = page => page.on('pageerror', e => pageErrors.push(e.message))
const bodyText = page => page.evaluate(() => document.body?.innerText || '')
const storedState = page => page.evaluate(async () => {
  const local = JSON.parse(localStorage.getItem('gym_state_v1') || 'null')
  const mirror = await new Promise(resolve => {
    const req = indexedDB.open('sky-state', 1)
    req.onsuccess = () => {
      const tx = req.result.transaction('state').objectStore('state').get('state')
      tx.onsuccess = () => resolve(tx.result || null)
      tx.onerror = () => resolve(null)
    }
    req.onerror = () => resolve(null)
  })
  return { local, mirror }
})
// Counts ticked sets on the Workout screen, opening it first when another screen is showing.
const checkedSets = async page => {
  if (!page.url().includes('#/workout')) await page.goto(base + '#/workout', { waitUntil: 'load' }).catch(() => {})
  await page.waitForTimeout(700)
  return page.evaluate(() => document.querySelectorAll('[role=checkbox][aria-checked=true]').length)
}

try {
  // 1. Online first visit installs the service worker and caches the shell.
  let ctx = await launch()
  await seedStorage(ctx, seed)
  await freezeClock(ctx, cfg.today)
  const page = ctx.pages()[0] ?? await ctx.newPage()
  track(page)
  await page.goto(base, { waitUntil: 'load' })
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload({ waitUntil: 'load' })
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 8000 }).catch(() => {})
  check('service worker controls the page after first online load', await page.evaluate(() => !!navigator.serviceWorker.controller))
  const cached = await page.evaluate(async () => {
    const c = await caches.open('sky-rt-v1')
    return (await c.keys()).map(r => new URL(r.url).pathname)
  })
  check('app shell (index.html) is in the runtime cache', cached.some(p => p === '/' || p.endsWith('/index.html')), `${cached.length} entries`)
  check('built JS/CSS assets are in the runtime cache', cached.some(p => p.startsWith('/assets/')))

  // 2. Offline: reload the app and check it renders with the offline badge.
  await ctx.setOffline(true)
  await page.reload({ waitUntil: 'load' }).catch(() => {})
  await page.waitForTimeout(1200)
  const text = await bodyText(page)
  check('app renders offline after reload', !text.includes('Something went wrong') && text.length > 40, `${text.length} chars`)
  check('offline badge is shown', text.includes('Offline · serving locally'))

  // 3. Every screen opens offline without an error boundary.
  for (const route of ['#/home', '#/plan', '#/stats', '#/history', '#/library', '#/settings']) {
    await page.goto(base + route, { waitUntil: 'load' }).catch(() => {})
    await page.waitForTimeout(500)
    const t = await bodyText(page)
    check(`screen ${route} opens offline`, !t.includes('Something went wrong') && t.length > 40, `${t.length} chars`)
  }

  // 4. Log a set offline, then verify it reached both stores.
  await page.goto(base + '#/home', { waitUntil: 'load' }).catch(() => {})
  await page.waitForTimeout(400)
  await page.locator('button').filter({ hasText: /Start workout/ }).first().click()
  await page.waitForTimeout(300)
  await page.locator('button').filter({ hasText: /Save and start|Start without/i }).first().click()
  await page.waitForTimeout(800)
  const before = await checkedSets(page)
  await page.locator('[role=checkbox]').first().click()
  await page.waitForTimeout(1500)
  const after = await checkedSets(page)
  check('a set can be ticked offline', after === before + 1, `${before} -> ${after}`)

  const { local, mirror } = await storedState(page)
  check('ticked set is saved to localStorage', !!local?.active && JSON.stringify(local.active).includes('"done":true'))
  check('ticked set is mirrored to IndexedDB', !!mirror?.active && JSON.stringify(mirror.active) === JSON.stringify(local?.active))

  // 5. Reload offline: the logged set is still there.
  await page.reload({ waitUntil: 'load' }).catch(() => {})
  await page.waitForTimeout(1500)
  check('logged set survives an offline reload', (await checkedSets(page)) === after)

  // 6. Restart the browser offline: the set is still there.
  await ctx.close()
  ctx = await launch()
  await ctx.setOffline(true)
  const page2 = ctx.pages()[0] ?? await ctx.newPage()
  track(page2)
  await page2.goto(base, { waitUntil: 'load' }).catch(() => {})
  await page2.waitForTimeout(1500)
  check('logged set survives a browser restart while offline', (await checkedSets(page2)) === after)

  // 7. localStorage copy lost (e.g. cleared by the OS): IndexedDB restores it.
  await page2.evaluate(() => localStorage.removeItem('gym_state_v1'))
  await page2.reload({ waitUntil: 'load' }).catch(() => {})
  await page2.waitForTimeout(1500)
  check('IndexedDB copy restores the workout when localStorage is lost', (await checkedSets(page2)) === after)

  // 8. Log a weigh-in and finish the workout, both offline, then restart and check they persisted.
  const start = await storedState(page2)
  const beforeW = start.local.workouts.length, beforeB = (start.local.bodyweight || []).length
  await page2.goto(base + '#/home', { waitUntil: 'load' }).catch(() => {})
  await page2.waitForTimeout(400)
  await page2.locator('button').filter({ hasText: /^\s*Log\s*$/ }).first().click()
  await page2.waitForTimeout(400)
  await page2.locator('input').first().fill('82.5')
  await page2.locator('button').filter({ hasText: /^\s*Save\s*$/ }).first().click()
  await page2.waitForTimeout(600)
  await page2.goto(base + '#/workout', { waitUntil: 'load' }).catch(() => {})
  await page2.waitForTimeout(600)
  await page2.locator('button[aria-label="Finish"]').first().click()
  await page2.waitForTimeout(600)
  await page2.locator('button').filter({ hasText: /Finish workout|Finish anyway/ }).first().click({ timeout: 2000 }).catch(() => {})
  await page2.waitForTimeout(1200)
  const done = await storedState(page2)
  check('weigh-in is saved offline', (done.local.bodyweight || []).length === beforeB + 1, `${beforeB} -> ${(done.local.bodyweight || []).length}`)
  check('finished workout is moved to history offline', done.local.workouts.length === beforeW + 1 && done.local.active == null, `${beforeW} -> ${done.local.workouts.length}`)
  check('weigh-in and finished workout are mirrored to IndexedDB', done.mirror?.workouts?.length === done.local.workouts.length && (done.mirror.bodyweight || []).length === (done.local.bodyweight || []).length)
  await ctx.close()
  ctx = await launch()
  await ctx.setOffline(true)
  const page3 = ctx.pages()[0] ?? await ctx.newPage()
  track(page3)
  await page3.goto(base, { waitUntil: 'load' }).catch(() => {})
  await page3.waitForTimeout(1500)
  const again = await storedState(page3)
  check('weigh-in and finished workout survive a restart while offline', again.local.workouts.length === beforeW + 1 && (again.local.bodyweight || []).length === beforeB + 1)

  // 9. Back online: the app still works and keeps the data.
  await ctx.setOffline(false)
  await page3.reload({ waitUntil: 'load' }).catch(() => {})
  await page3.waitForTimeout(1200)
  const online = await storedState(page3)
  check('app keeps the data when back online', online.local.workouts.length === beforeW + 1 && (online.local.bodyweight || []).length === beforeB + 1)
  await ctx.close()
} finally {
  server.kill()
}

check('no uncaught page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '))
const failed = results.filter(r => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)
