// From an empty profile: load the starter plan, build a new routine with one exercise, and schedule it on Tuesday.
export const seed = 'empty'
export default async ({ page, go, step, state, expect }) => {
  await step('plan-empty', () => go('/plan'))
  await step('load-starter-plan', async () => {
    await page.getByRole('button', { name: 'Load starter plan' }).click()
    await expect(page.getByRole('button', { name: 'Monday: Push Day' })).toBeVisible()
  })
  const starter = await state('starter-loaded')
  expect(starter.local.routines.map(r => r.name)).toEqual(['Push Day', 'Pull Day', 'Leg Day'])

  await step('new-routine', async () => {
    await page.getByRole('button', { name: 'New', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'New routine' })).toBeVisible()
    await page.getByRole('textbox', { name: 'Routine name' }).fill('Goblet Day')
    await page.getByRole('textbox', { name: 'Routine name' }).blur()
  })
  const picker = page.getByRole('dialog', { name: 'Add exercise' })
  await step('pick-exercise', async () => {
    await page.getByRole('button', { name: 'Add exercise' }).click()
    await picker.getByRole('textbox', { name: 'Search exercises' }).fill('goblet squat')
    await picker.getByRole('button', { name: 'dumbbell goblet squat' }).click()
  })
  const config = page.getByRole('dialog', { name: 'dumbbell goblet squat' })
  await step('configure-and-add', async () => {
    await config.getByRole('textbox', { name: 'Weight (kg)' }).fill('24')
    await config.getByRole('button', { name: 'Add to routine' }).click()
    await expect(config).toBeHidden()
    // The picker stays open for more adds; close it to see the routine.
    await expect(picker.getByRole('button', { name: /^Chosen/ })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(picker).toBeHidden()
    await expect(page.getByText(/dumbbell goblet squat\s*3 × 10 · 24 kg/)).toBeVisible()
  })

  await step('schedule-tuesday', async () => {
    await page.getByRole('button', { name: 'Plan', exact: true }).first().click()
    await page.getByRole('button', { name: 'Tuesday: Rest' }).click()
    await page.getByRole('dialog', { name: 'Tuesday' }).getByText('Goblet Day').click()
    await expect(page.getByRole('button', { name: 'Tuesday: Goblet Day' })).toBeVisible()
  })
  const after = await state('after')
  expect(after.storesAgree).toBe(true)
  const goblet = after.local.routines.find(r => r.name === 'Goblet Day')
  expect(goblet.ex).toEqual([expect.objectContaining({ sets: 3, reps: 10, weight: 24 })])
  expect(after.local.week[2]).toBe(goblet.id)

  // Second view: Home's week strip opens Tuesday's routine.
  await step('home-tuesday', async () => {
    await go('/home')
    await page.getByRole('button', { name: 'Tuesday 10 November' }).click()
    await expect(page.getByRole('dialog', { name: 'Tue 10 Nov' })).toContainText('Weekly plan: Goblet Day')
  })
}
