import { buildSeed } from '../../review/lib.mjs'

export const seed = { ...buildSeed({ today: '2026-11-09' }), lastExport: null }

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'

/** @param {any} journey */
export default async ({ page, go, step, state, expect }) => {
  await go('/home')
  const before = await state('before')
  await step('finish-a-workout', async () => {
    await page.getByRole('button', { name: 'Start workout' }).click()
    await page.getByRole('button', { name: 'Start without weighing in' }).click()
    await page.getByRole('button', { name: 'Log set' }).click()
    await page.getByRole('button', { name: 'Exercise 1 of 6' }).click()
    await page.getByRole('dialog', { name: 'Push Day' }).getByRole('button', { name: 'Finish workout' }).click()
    await page.getByRole('alertdialog', { name: 'Finish early?' }).getByRole('button', { name: 'Finish workout' }).click()
  })
  const ask = page.getByRole('dialog', { name: 'Back up your log' })
  await step('done-asks-for-a-backup', async () => {
    await page.getByRole('dialog', { name: /^Push Day\s*done$/ }).getByRole('button', { name: 'Done' }).dblclick({ delay: 60 })
    await expect(ask).toContainText(`Your ${before.local.workouts.length + 1} workouts are only on this phone.`)
    await expect(page).toHaveURL(/#\/home$/)
  })
  await step('back-up-now', async () => {
    const save = ask.getByRole('button', { name: 'Back up now' })
    await expect(save).toBeEnabled()
    const download = page.waitForEvent('download')
    await save.click()
    expect((await download).suggestedFilename()).toBe('sky-backup-2026-11-09.json')
    await expect(ask).toBeHidden()
    await expect(page).toHaveURL(/#\/home$/)
  })
  const after = await state('after')
  expect(after.storesAgree).toBe(true)
  expect(after.local.lastExport).toBeGreaterThan(0)

  await step('reset', async () => {
    await go('/settings')
    await page.getByRole('button', { name: 'Reset everything' }).click()
    await page.getByRole('button', { name: 'Delete everything' }).click()
    await expect(page).toHaveURL(/#\/home$/)
  })
  await page.addInitScript((/** @type {string} */ ua) => { Object.defineProperty(navigator, 'userAgent', { get: () => ua }) }, IPHONE)
  await page.reload()
  const install = page.getByRole('dialog', { name: 'Add Sky to your Home Screen' })
  await step('iphone-asks-before-the-first-plan', async () => {
    await page.getByRole('button', { name: 'Load starter plan' }).click()
    await expect(install).toBeVisible()
  })
  expect((await state('nothing-loaded')).local.routines).toHaveLength(0)
  await step('keep-using-safari', async () => {
    await install.getByRole('button', { name: 'Keep using Safari' }).click()
    await expect(install).toBeHidden()
    await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible()
  })
  expect((await state('plan-loaded')).local.routines).toHaveLength(3)
}
