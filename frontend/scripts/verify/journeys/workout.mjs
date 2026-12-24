export default async ({ page, go, step, check, state, expect }) => {
  await step('home', () => go('/home'))
  const before = await state('before')

  await step('start-workout', () => page.getByRole('button', { name: 'Start workout' }).click())
  await expect(page.getByRole('dialog', { name: 'Quick check-in' })).toBeVisible()
  await step('weigh-in-and-start', async () => {
    await page.getByRole('textbox', { name: 'Body weight (kg)' }).fill('82.4')
    await page.getByRole('button', { name: 'Save and start workout' }).click()
  })
  await check('lands-on-workout', () => expect(page).toHaveURL(/#\/workout$/, { timeout: 3000 }))

  await step('minimise', async () => {
    await page.getByRole('banner').getByRole('button', { name: 'Minimize workout' }).click()
    await expect(page.getByRole('button', { name: 'Resume workout' })).toBeVisible()
  })
  await step('resume', () => page.getByRole('button', { name: 'Resume workout' }).click())
  await expect(page).toHaveURL(/#\/workout$/)
  await expect(page.getByRole('heading', { level: 2, name: 'barbell bench press' })).toBeVisible()

  const overview = page.getByRole('dialog', { name: 'Push Day' })
  await step('overview', async () => {
    await page.getByRole('button', { name: 'Exercise 1 of 6' }).click()
    await expect(overview.getByRole('button', { name: 'chest dip 3 sets' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(overview).toBeHidden()
  })

  await step('log-set-1', async () => {
    await page.getByRole('button', { name: 'Log set' }).click()
    await expect(page.getByRole('timer')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Set 2 of 4' })).toBeVisible()
  })
  const mid = await state('set-logged')
  expect(mid.storesAgree).toBe(true)
  expect(mid.local.active.entries[0].sets[0]).toMatchObject({ w: 97.5, r: 8, done: true })
  expect(mid.local.bodyweight.at(-1)).toMatchObject({ d: '2026-11-09', w: 82.4 })

  await step('undo-and-log-again', async () => {
    await page.getByRole('button', { name: 'Undo set 1' }).click()
    await expect(page.getByRole('button', { name: 'Set 1 of 4' })).toBeVisible()
    await page.waitForTimeout(1200)
    await page.getByRole('button', { name: 'Log set' }).click()
    await expect(page.getByRole('button', { name: 'Set 2 of 4' })).toBeVisible()
  })
  await step('skip-rest', async () => {
    await page.waitForTimeout(1200)
    await page.getByRole('button', { name: 'Skip rest' }).click()
    await expect(page.getByRole('timer')).toHaveCount(0)
  })

  await step('finish', async () => {
    await page.getByRole('button', { name: 'Exercise 1 of 6' }).click()
    await overview.getByRole('button', { name: 'Finish workout' }).click()
  })
  await step('confirm-finish-early', async () => {
    const early = page.getByRole('alertdialog', { name: 'Finish early?' })
    await expect(early).toBeVisible()
    await early.getByRole('button', { name: 'Finish workout' }).click()
  })
  const summary = page.getByRole('dialog', { name: /^Push Day\s*done$/ })
  await expect(summary).toContainText(/780\s*kg/)
  await expect(summary).toContainText('1 set')
  await step('summary-done', () => summary.getByRole('button', { name: 'Done' }).click())

  const after = await state('after')
  expect(after.storesAgree).toBe(true)
  expect(after.local.active).toBeNull()
  expect(after.local.workouts.length).toBe(before.local.workouts.length + 1)
  expect(after.local.workouts.at(-1)).toMatchObject({ d: '2026-11-09', name: 'Push Day', routineId: 'push' })

  await step('history-shows-it', async () => {
    await go('/history')
    await expect(page.locator('.line .day')).toHaveCount(before.local.workouts.length + 1)
    await expect(page.getByRole('button', { name: /^Mon 9 Push Day/ })).toBeVisible()
  })
}
