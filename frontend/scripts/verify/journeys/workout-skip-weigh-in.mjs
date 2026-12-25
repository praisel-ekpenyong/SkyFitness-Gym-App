export default async ({ page, go, step, check, state, expect }) => {
  await step('home', () => go('/home'))
  const before = await state('before')

  await step('close-check-in', async () => {
    await page.getByRole('button', { name: 'Start workout' }).click()
    await page.getByRole('dialog', { name: 'Quick check-in' }).getByRole('button', { name: 'Close' }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible()
  })
  await step('start-workout', () => page.getByRole('button', { name: 'Start workout' }).click())
  await step('start-without-weighing-in', () => page.getByRole('dialog', { name: 'Quick check-in' }).getByRole('button', { name: 'Start without weighing in' }).click())
  await check('lands-on-workout', () => expect(page).toHaveURL(/#\/workout$/, { timeout: 3000 }))
  await expect(page.getByRole('button', { name: 'Exercise 1 of 6' })).toBeVisible()
  const running = await state('running')
  expect(running.storesAgree).toBe(true)
  expect(running.local.active).toMatchObject({ routineId: 'push' })
  expect(running.local.bodyweight.some(b => b.d === '2026-11-09')).toBe(false)

  await step('discard', async () => {
    await page.getByRole('button', { name: 'Exercise 1 of 6' }).click()
    await page.getByRole('button', { name: 'Discard workout' }).click()
    await page.getByRole('alertdialog', { name: 'Discard workout?' }).getByRole('button', { name: 'Discard' }).click()
  })
  await check('discard-leaves-workout', () => expect(page).not.toHaveURL(/#\/workout$/, { timeout: 3000 }))
  const after = await state('after')
  expect(after.storesAgree).toBe(true)
  expect(after.local.active).toBeNull()
  expect(after.local.workouts.length).toBe(before.local.workouts.length)

  await step('home-after-discard', async () => {
    await go('/home')
    await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible()
  })

  await step('turn-question-off', async () => {
    await go('/settings')
    await page.getByRole('switch', { name: 'Ask for body weight' }).click()
    await expect(page.getByRole('switch', { name: 'Ask for body weight' })).not.toBeChecked()
  })
  await step('starts-without-asking', async () => {
    await go('/home')
    await page.getByRole('button', { name: 'Start workout' }).click()
    await expect(page.getByRole('button', { name: 'Exercise 1 of 6' })).toBeVisible()
  })
  const off = await state('question-off')
  expect(off.storesAgree).toBe(true)
  expect(off.local.askWeighIn).toBe(false)
  expect(off.local.bodyweight).toEqual(before.local.bodyweight)
}
