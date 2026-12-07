// Start today's routine without weighing in, then discard the workout.
// Seed: demo (Push Day today, no weigh-in today).
export default async ({ page, go, step, check, state, expect }) => {
  await step('home', () => go('/home'))
  const before = await state('before')

  await step('start-workout', () => page.getByRole('button', { name: 'Start workout' }).click())
  await step('start-without-weighing-in', () => page.getByRole('dialog', { name: 'Quick check-in' }).getByRole('button', { name: 'Start without weighing in' }).click())
  await check('lands-on-workout', () => expect(page).toHaveURL(/#\/workout$/, { timeout: 3000 }))
  await expect(page.getByRole('heading', { level: 1, name: 'Push Day' })).toBeVisible()
  const running = await state('running')
  expect(running.storesAgree).toBe(true)
  expect(running.local.active).toMatchObject({ routineId: 'push' })
  expect(running.local.bodyweight.some(b => b.d === '2026-11-09')).toBe(false)

  await step('discard', async () => {
    await page.getByRole('button', { name: 'Discard workout' }).click()
    await page.getByRole('alertdialog', { name: 'Discard workout?' }).getByRole('button', { name: 'Discard' }).click()
  })
  await check('discard-leaves-workout', () => expect(page).not.toHaveURL(/#\/workout$/, { timeout: 3000 }))
  const after = await state('after')
  expect(after.storesAgree).toBe(true)
  expect(after.local.active).toBeNull()
  expect(after.local.workouts.length).toBe(before.local.workouts.length)

  // Second view: Home offers a fresh start, not Resume.
  await step('home-after-discard', async () => {
    await go('/home')
    await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible()
  })
}
