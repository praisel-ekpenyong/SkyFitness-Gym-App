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
  await step('resume-from-nav', () => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Resume' }).click())
  await expect(page).toHaveURL(/#\/workout$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Push Day' })).toBeVisible()
  await expect(page.getByText('0/19 sets')).toBeVisible()

  await step('log-set-1', async () => {
    await page.getByRole('checkbox', { name: 'Complete set 1' }).click()
    await expect(page.getByRole('checkbox', { name: 'Complete set 1' })).toBeChecked()
    await expect(page.getByRole('timer')).toBeVisible()
  })
  const mid = await state('set-logged')
  expect(mid.storesAgree).toBe(true)
  expect(mid.local.active.entries[0].sets[0]).toMatchObject({ w: 97.5, r: 8, done: true })
  expect(mid.local.bodyweight.at(-1)).toMatchObject({ d: '2026-11-09', w: 82.4 })

  const third = page.getByRole('button', { name: 'Set 3 of 4' })
  await step('open-set-by-tap-on-row', async () => {
    await third.evaluate((/** @type {Element} */ el) => el.scrollIntoView({ block: 'center' }))
    const reps = await page.getByRole('textbox', { name: 'Set 3 Reps' }).boundingBox()
    if (!reps) throw new Error('set 3 is not on screen')
    await page.mouse.click(reps.x + reps.width + 12, reps.y + reps.height / 2)
    await expect(third).toHaveAttribute('aria-expanded', 'true')
  })
  await step('fold-by-enter-open-by-space', async () => {
    await third.focus()
    await page.keyboard.press('Enter')
    await expect(third).toHaveAttribute('aria-expanded', 'false')
    await page.keyboard.press('Space')
    await expect(third).toHaveAttribute('aria-expanded', 'true')
  })

  await step('tap-on-folded-field-focuses-it-only', async () => {
    const field = page.getByRole('textbox', { name: 'Set 4 Reps' })
    await field.evaluate((/** @type {Element} */ el) => el.scrollIntoView({ block: 'center' }))
    const box = await field.boundingBox()
    if (!box) throw new Error('set 4 is not on screen')
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await expect(field).toBeFocused()
    await expect(page.getByRole('button', { name: 'Set 4 of 4' })).toHaveAttribute('aria-expanded', 'false')
  })

  await step('finish', () => page.getByRole('banner').getByRole('button', { name: 'Finish' }).click())
  await step('confirm-finish-early', async () => {
    await expect(page.getByRole('alertdialog', { name: 'Finish early?' })).toBeVisible()
    await page.getByRole('button', { name: 'Finish workout' }).click()
  })
  const summary = page.getByRole('dialog', { name: 'Workout logged' })
  await expect(summary).toContainText(/Volume\s*780\s*kg/)
  await expect(summary).toContainText(/Sets\s*1Records/)
  await step('summary-done', () => summary.getByRole('button', { name: 'Done' }).click())

  const after = await state('after')
  expect(after.storesAgree).toBe(true)
  expect(after.local.active).toBeNull()
  expect(after.local.workouts.length).toBe(before.local.workouts.length + 1)
  expect(after.local.workouts.at(-1)).toMatchObject({ d: '2026-11-09', name: 'Push Day', routineId: 'push' })

  await step('history-shows-it', async () => {
    await go('/history')
    await expect(page.getByText(`${before.local.workouts.length + 1} workouts`)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Push Day, Mon 9 Nov, 1 sets' })).toBeVisible()
  })
}
