// Log a weigh-in from Home, replace it with a second same-day entry, delete an older one, and read the result back.
// Seed: demo (latest weigh-in is 82.8 kg on Sat 7 Nov; today is Mon 9 Nov).
export default async ({ page, go, step, state, expect }) => {
  await step('home', () => go('/home'))
  const before = await state('before')
  const sheet = page.getByRole('dialog', { name: 'Log body weight' })

  await step('open-log', async () => {
    await page.getByRole('button', { name: 'Log', exact: true }).click()
    await expect(sheet).toBeVisible()
  })
  await step('save-81.4', async () => {
    await sheet.getByRole('textbox', { name: 'Body weight (kg)' }).fill('81.4')
    await sheet.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Weight saved')).toBeVisible()
    await expect(sheet).toBeHidden()
  })
  await expect(page.getByRole('img', { name: /latest 81\.4 kg/ })).toBeVisible()

  await step('same-day-replaces', async () => {
    await page.getByRole('button', { name: 'Log', exact: true }).click()
    await sheet.getByRole('button', { name: 'Increase by 0.1 kg' }).click()
    await expect(sheet.getByRole('textbox', { name: 'Body weight (kg)' })).toHaveValue('81.5')
    await sheet.getByRole('button', { name: 'Save' }).click()
    await expect(sheet).toBeHidden()
  })
  const mid = await state('after-two-saves')
  expect(mid.storesAgree).toBe(true)
  expect(mid.local.bodyweight.filter(b => b.d === '2026-11-09')).toEqual([expect.objectContaining({ w: 81.5 })])
  expect(mid.local.bodyweight.length).toBe(before.local.bodyweight.length + 1)

  await step('delete-sat-7-nov', async () => {
    await page.getByRole('button', { name: 'Log', exact: true }).click()
    await sheet.getByRole('button', { name: 'Delete entry for Sat 7 Nov' }).click()
    await page.getByRole('alertdialog', { name: 'Delete entry for Sat 7 Nov?' }).getByRole('button', { name: 'Delete' }).click()
    await expect(sheet.getByRole('button', { name: 'Delete entry for Sat 7 Nov' })).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
  })
  const after = await state('after')
  expect(after.storesAgree).toBe(true)
  expect(after.local.bodyweight.some(b => b.d === '2026-11-07')).toBe(false)

  // Second view: the Stats body-weight tile reads the same log.
  await step('stats-view', async () => {
    await go('/stats')
    await expect(page.getByRole('img', { name: /Chart of \d+ readings, latest 81\.5 kg/ })).toBeVisible()
  })
}
