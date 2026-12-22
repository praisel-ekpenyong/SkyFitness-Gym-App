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
    await expect(picker.getByRole('button', { name: /^Chosen/ })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(picker).toBeHidden()
    await expect(page.getByText(/dumbbell goblet squat\s*3 × 10 · 24 kg/)).toBeVisible()
  })

  /** @param {import('playwright-core').Locator} row */
  const tabTo = async row => {
    for (let i = 0; i < 30 && !(await row.evaluate(el => el === document.activeElement)); i++) await page.keyboard.press('Tab')
    await expect(row).toBeFocused()
  }
  await step('open-editor-row-by-enter', async () => {
    await tabTo(page.getByRole('button', { name: 'dumbbell goblet squat' }))
    await page.keyboard.press('Enter')
    await expect(config).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(config).toBeHidden()
  })
  await step('add-to-routine-by-enter', async () => {
    await go('/library')
    await page.getByRole('textbox', { name: 'Search exercises' }).fill('goblet squat')
    await page.getByRole('button', { name: 'dumbbell goblet squat', exact: true }).click()
    await config.getByRole('button', { name: 'Add to a routine' }).click()
    const chooser = page.getByRole('dialog', { name: 'Add “dumbbell goblet squat”' })
    await tabTo(chooser.getByRole('button', { name: /^Leg Day/ }))
    await page.keyboard.press('Enter')
    await expect(config.getByRole('button', { name: 'Add to routine' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(config.getByRole('button', { name: 'Add to routine' })).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(config).toBeHidden()
  })

  await step('schedule-tuesday', async () => {
    await page.getByRole('button', { name: 'Plan', exact: true }).first().click()
    await page.getByRole('button', { name: 'Tuesday: Rest' }).click()
    await tabTo(page.getByRole('dialog', { name: 'Tuesday' }).getByRole('button', { name: /^Goblet Day/ }))
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: 'Tuesday: Goblet Day' })).toBeVisible()
  })
  await step('held-enter-opens-only', async () => {
    const tuesday = page.getByRole('button', { name: 'Tuesday: Goblet Day' })
    await tuesday.focus()
    await page.keyboard.down('Enter')
    await expect(page.getByRole('dialog', { name: 'Tuesday' }).getByRole('button', { name: 'Rest day' })).toBeFocused()
    await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')
    await expect(page.getByRole('dialog', { name: 'Tuesday' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(tuesday).toBeVisible()
  })
  const after = await state('after')
  expect(after.storesAgree).toBe(true)
  const goblet = after.local.routines.find(r => r.name === 'Goblet Day')
  expect(goblet.ex).toEqual([expect.objectContaining({ sets: 3, reps: 10, weight: 24 })])
  expect(after.local.week[2]).toBe(goblet.id)

  await step('home-tuesday', async () => {
    await go('/home')
    await page.getByRole('button', { name: 'Tuesday 10 November' }).click()
    await expect(page.getByRole('dialog', { name: 'Tue 10 Nov' })).toContainText('Weekly plan: Goblet Day')
  })
  const day = page.getByRole('dialog', { name: 'Tue 10 Nov' })
  await step('override-by-enter', async () => {
    await tabTo(day.getByRole('button', { name: 'Rest / skip this day' }))
    await page.keyboard.press('Enter')
    await expect(day).toBeHidden()
  })
  expect((await state('rest-by-keyboard')).local.dayPlan).toEqual({ '2026-11-10': 'rest' })
  await step('weekly-plan-by-space', async () => {
    await page.getByRole('button', { name: 'Tuesday 10 November' }).click()
    await tabTo(day.getByRole('button', { name: 'Back to weekly plan' }))
    await page.keyboard.press('Space')
    await expect(day).toBeHidden()
  })
  expect((await state('weekly-plan-by-keyboard')).local.dayPlan).toEqual({})
}
