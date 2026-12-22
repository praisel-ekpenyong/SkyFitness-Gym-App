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
  const chooser = page.getByRole('dialog', { name: 'Add “dumbbell goblet squat”' })
  await step('add-to-routine-by-enter', async () => {
    await go('/library')
    await page.getByRole('textbox', { name: 'Search exercises' }).fill('goblet squat')
    await page.getByRole('button', { name: 'dumbbell goblet squat', exact: true }).click()
    await config.getByRole('button', { name: 'Add to a routine' }).click()
    await tabTo(chooser.getByRole('button', { name: /^Leg Day/ }))
    await page.keyboard.press('Enter')
    await config.getByRole('button', { name: 'Add to routine' }).click()
    await expect(page.getByText('“dumbbell goblet squat” added to Leg Day')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(config).toBeHidden()
  })
  /** @typedef {{ name: string, ex: { id: string }[] }[]} Saved */
  /** @type {Saved} */
  const added = (await state('added-to-leg-day')).local.routines
  const gobletId = added.find(r => r.name === 'Goblet Day')?.ex[0]?.id
  const legs = added.find(r => r.name === 'Leg Day')
  expect(legs?.ex.map(e => e.id)).toEqual([...starter.local.routines[2].ex.map((/** @type {{ id: string }} */ e) => e.id), gobletId])

  await step('new-routine-from-chooser-by-space', async () => {
    await page.getByRole('button', { name: 'dumbbell goblet squat', exact: true }).click()
    await config.getByRole('button', { name: 'Add to a routine' }).click()
    await tabTo(chooser.getByRole('button', { name: /^New routine/ }))
    await page.keyboard.press('Space')
    await config.getByRole('button', { name: 'Add to routine' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'New routine' })).toBeVisible()
  })
  /** @type {Saved} */
  const made = (await state('new-routine-from-chooser')).local.routines
  expect(made.map(r => r.name)).toEqual(['Push Day', 'Pull Day', 'Leg Day', 'Goblet Day', 'New routine'])
  expect(made[4].ex.map(e => e.id)).toEqual([gobletId])

  await step('editor-row-blank-tap-opens-move-tap-does-not', async () => {
    await go('/plan/r/' + starter.local.routines[0].id)
    /** @type {string[]} */
    const [first, second] = starter.local.routines[0].ex.map((/** @type {{ id: string }} */ e) => e.id)
    const open = page.getByRole('button', { name: 'barbell bench press', exact: true })
    const down = page.getByRole('button', { name: 'Move down' }).first()
    await down.evaluate((/** @type {Element} */ el) => el.scrollIntoView({ block: 'center' }))
    const text = await open.boundingBox()
    const key = await down.boundingBox()
    if (!text || !key) throw new Error('the first row is not on screen')
    const sheet = page.getByRole('dialog', { name: 'barbell bench press' })
    await page.mouse.click(text.x + 4, key.y + key.height / 2)
    await expect(sheet).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
    await page.mouse.click(key.x + key.width / 2, key.y + key.height / 2)
    const order = async () => (await page.evaluate(() => JSON.parse(localStorage.getItem('gym_state_v1') || 'null'))).routines[0].ex.slice(0, 2).map((/** @type {{ id: string }} */ e) => e.id)
    await expect.poll(order).toEqual([second, first])
    await expect(page.getByRole('dialog')).toHaveCount(0)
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
