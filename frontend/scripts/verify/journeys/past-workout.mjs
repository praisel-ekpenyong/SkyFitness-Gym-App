import { buildSeed } from '../../review/lib.mjs'

const demo = buildSeed({ today: '2026-11-09' })
export const seed = { ...demo, workouts: demo.workouts.filter(w => w.d !== '2026-11-04') }

/** @param {Record<string, any>} ctx */
export default async ({ page, go, step, check, state, expect }) => {
  const day = (/** @type {string} */ date) => page.getByRole('dialog').getByRole('button', { name: date, exact: true })
  const list = page.getByRole('dialog', { name: 'Pull Day' })

  await step('history', () => go('/history'))
  const before = await state('before')
  await step('older-day', async () => {
    await page.getByRole('button', { name: 'Calendar' }).click()
    await day('4 Planned').click()
    await expect(page.getByRole('dialog', { name: 'Wed 4 Nov' }).getByText('What did you train?')).toBeVisible()
  })
  await step('checklist', async () => {
    await page.getByRole('button', { name: /^Pull Day/ }).click()
    await expect(list.getByText('Wed 4 Nov')).toBeVisible()
  })
  await step('leave-one-out', () => list.getByRole('checkbox').last().click())
  await step('change-a-set', async () => {
    await list.getByRole('button', { name: /sets, / }).first().click()
    await page.getByRole('textbox', { name: 'Set 1 Reps' }).fill('4')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('textbox', { name: 'Set 1 Reps' })).toBeHidden()
  })
  await step('back-asks-first', async () => {
    await page.goBack()
    const ask = page.getByRole('alertdialog', { name: 'Discard this workout?' })
    await ask.getByRole('button', { name: 'Cancel' }).click()
    await expect(ask).toBeHidden()
    await expect(list).toBeVisible()
  })
  await step('save', async () => {
    await list.getByRole('button', { name: 'Save workout' }).click()
    await expect(page.getByText('Pull Day saved to Wed 4 Nov')).toBeVisible()
    await expect(list).toBeHidden()
  })
  await check('stays-on-history', () => expect(page).toHaveURL(/#\/history$/))

  const after = await state('after')
  expect(after.storesAgree).toBe(true)
  const { workouts: was, _ts: _a, ...rest } = before.local
  const { workouts: now, _ts: _b, ...restNow } = after.local
  expect(restNow).toEqual(rest)
  const saved = now.find((/** @type {{ d: string }} */ w) => w.d === '2026-11-04')
  expect(now.filter((/** @type {object} */ w) => w !== saved)).toEqual(was)
  expect(saved.end ?? null).toBe(null)
  expect(saved.entries[0].sets.find((/** @type {{ r: number }} */ s) => s.r === 4)).toBeTruthy()

  await step('correct-sets', async () => {
    await page.reload()
    await page.getByRole('button', { name: 'Calendar' }).click()
    await day('4 Trained').click()
    await page.getByRole('button', { name: 'Edit workout' }).click()
    await expect(page.getByRole('textbox', { name: 'Set 1 Reps' }).first()).toHaveValue('4')
  })
}
