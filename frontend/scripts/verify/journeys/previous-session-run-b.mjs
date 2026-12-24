const rows = (w, r, n) => Array.from({ length: n }, () => ({ w, r, done: true }))
const at = (month, day) => Date.UTC(2026, month, day, 18, 5, 0)

export const seed = {
  unit: 'kg',
  restSec: 90,
  sound: false,
  keepAwake: true,
  theme: 'dark',
  accent: 'lime',
  body: 'male',
  targetW: 80,
  bodyweight: [],
  routines: [
    { id: 'push', name: 'Push Day', icon: 'barbell', prog: 'linear', ex: [{ id: '0025', sets: 4, reps: 8, weight: 95, prog: 'linear', inc: 2.5 }] },
    { id: 'pull', name: 'Pull Day', icon: 'pullup', prog: 'linear', ex: [{ id: '0025', sets: 4, reps: 8, weight: 60 }] },
  ],
  week: { 1: 'push', 3: 'pull' },
  dayPlan: {},
  exWeights: {},
  workouts: [
    {
      id: 'w-push-2', d: '2026-11-02', name: 'Push Day', routineId: 'push', start: at(10, 2), end: at(10, 2) + 3600000, bw: null,
      entries: [{ id: '0025', target: { sets: 4, reps: 8, weight: 95, prog: 'linear', inc: 2.5 }, sets: rows(95, 8, 4) }],
    },
    {
      id: 'w-pull-4', d: '2026-11-04', name: 'Pull Day', routineId: 'pull', start: at(10, 4), end: at(10, 4) + 3600000, bw: null,
      entries: [{ id: '0025', target: { sets: 4, reps: 8, weight: 60 }, sets: rows(60, 5, 4) }],
    },
  ],
  active: null,
  customEx: [],
  gifSize: 'full',
  favorites: [],
  reminder: { on: false, time: '08:00', tz: null },
  effort: null,
  lastExport: null,
  displayName: 'Sam',
  v: 1,
}

export default async ({ page, go, step, check, state, expect }) => {
  await step('home', () => go('/home'))
  const before = await state('before')
  expect(before.local.workouts).toHaveLength(2)

  await step('start-workout', () => page.getByRole('button', { name: 'Start workout' }).click())
  await step('weigh-in-and-start', async () => {
    await expect(page.getByRole('dialog', { name: 'Quick check-in' })).toBeVisible()
    await page.getByRole('textbox', { name: 'Body weight (kg)' }).fill('82.4')
    await page.getByRole('button', { name: 'Save and start workout' }).click()
    await expect(page).toHaveURL(/#\/workout$/)
    await expect(page.getByRole('heading', { level: 2, name: 'barbell bench press' })).toBeVisible()
  })

  await step('bench-block', async () => {
    await expect(page.getByRole('heading', { level: 2, name: /barbell bench press/i })).toBeVisible()
    await page.getByRole('button', { name: 'Set 1 of 4' }).click()
    await expect(page.getByText(/^Last time in Pull Day/)).toBeVisible()
    await expect(page.getByText(/Missed reps last time/).first()).toBeVisible()
  })
  await check('run-b-line-names-the-pull-session', () => expect(page.getByText(/^Last time in Pull Day/).first()).toContainText(/60×5, 60×5/))
  await step('close-sets', () => page.keyboard.press('Escape'))
  await check('run-b-first-row-is-preseeded-from-the-pull-session', async () => {
    await expect(page.getByRole('textbox', { name: /Set 1 Weight/ })).toHaveValue('60')
    await expect(page.getByRole('textbox', { name: 'Set 1 Reps' })).toHaveValue('8')
  })

  const started = await state('started')
  expect(started.storesAgree).toBe(true)
  expect(started.local.active.entries[0].sets[0]).toMatchObject({ w: 60, r: 8, done: false })
}
