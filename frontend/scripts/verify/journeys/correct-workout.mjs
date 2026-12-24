/** @param {Record<string, any>} journey */
export default async ({ page, go, step, state, expect }) => {
  await step('history', () => go('/history'))
  const before = (await state('before')).local.workouts
  await step('details', () => page.getByRole('button', { name: /^Fri 6 Leg Day/ }).click())
  await step('correct', () => page.getByRole('button', { name: 'Correct sets' }).click())
  const sheet = page.getByRole('dialog', { name: 'Correct workout' })
  await step('type', () => sheet.getByRole('textbox', { name: 'Set 1 Reps' }).first().fill('3'))
  await step('save', async () => {
    await sheet.getByRole('button', { name: 'Save corrections' }).click()
    await expect(page.getByText('Workout corrected')).toBeVisible()
  })
  const after = await state('after')
  expect(after.storesAgree).toBe(true)
  expect(after.local.workouts.slice(0, -1)).toEqual(before.slice(0, -1))
  expect(after.local.workouts.at(-1).entries.flatMap((/** @type {any} */ e) => e.sets).filter((/** @type {any} */ s) => s.r === 3).length).toBeGreaterThan(0)
}
