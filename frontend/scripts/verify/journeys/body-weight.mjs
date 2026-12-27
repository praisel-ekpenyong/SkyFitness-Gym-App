export default async ({ page, go, step, state, expect }) => {
  await step('weight', () => go('/stats?tab=weight'))
  const before = await state('before')
  const sheet = page.getByRole('dialog', { name: 'Log body weight' })

  await step('open-log', async () => {
    await page.getByRole('button', { name: 'Log weight', exact: true }).click()
    await expect(sheet).toBeVisible()
  })
  await step('save-81.4', async () => {
    await sheet.getByRole('textbox', { name: 'Body weight (kg)' }).fill('81.4')
    await sheet.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Weight saved')).toBeVisible()
    await expect(sheet).toBeHidden()
  })
  await expect(page.getByRole('slider', { name: /latest 81\.4 kg/ })).toBeVisible()

  await step('same-day-replaces', async () => {
    await page.getByRole('button', { name: 'Log weight', exact: true }).click()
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
    await page.getByRole('button', { name: 'Log weight', exact: true }).click()
    await sheet.getByRole('button', { name: 'Delete weigh-in for Sat 7 Nov' }).click()
    await page.getByRole('alertdialog', { name: 'Delete weigh-in for Sat 7 Nov?' }).getByRole('button', { name: 'Delete' }).click()
    await expect(sheet.getByRole('button', { name: 'Delete weigh-in for Sat 7 Nov' })).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
  })
  const after = await state('after')
  expect(after.storesAgree).toBe(true)
  expect(after.local.bodyweight.some(b => b.d === '2026-11-07')).toBe(false)

  await step('log-for-sun-8-nov', async () => {
    await page.getByRole('button', { name: 'Log weight', exact: true }).click()
    await sheet.getByRole('button', { name: 'Today, Mon 9 Nov' }).click()
    await page.getByRole('dialog', { name: 'November 2026' }).getByRole('button', { name: 'Sun 8 Nov' }).click()
    await sheet.getByRole('textbox', { name: 'Body weight (kg)' }).fill('82.2')
    await sheet.getByRole('button', { name: 'Save' }).click()
    await expect(sheet).toBeHidden()
    await expect(page.getByRole('button', { name: 'Sun 8 82.2 kg' })).toBeVisible()
  })
  await step('correct-thu-5-nov', async () => {
    await page.getByRole('button', { name: 'Thu 5 83 kg' }).click()
    const change = page.getByRole('dialog', { name: 'Thu 5 Nov' })
    await change.getByRole('textbox', { name: 'Body weight (kg)' }).fill('83.7')
    await change.getByRole('button', { name: 'Save' }).click()
    await expect(change).toBeHidden()
    await expect(page.getByRole('button', { name: 'Thu 5 83.7 kg' })).toBeVisible()
  })
  await step('delete-tue-3-nov', async () => {
    await page.getByRole('button', { name: 'Tue 3 83 kg' }).click()
    await page.getByRole('button', { name: 'Delete weigh-in' }).click()
    await page.getByRole('alertdialog', { name: 'Delete weigh-in for Tue 3 Nov?' }).getByRole('button', { name: 'Delete' }).click()
    await expect(page.getByRole('button', { name: /^Tue 3 / })).toBeHidden()
  })
  const listed = await state('after-list')
  expect(listed.storesAgree).toBe(true)
  /** @type {{ before: { d: string, w: number, t: number }[], now: { d: string }[] }} */
  const log = { before: before.local.bodyweight, now: listed.local.bodyweight }
  expect(log.now.filter(b => b.d >= '2026-11-01')).toEqual([
    log.before.find(b => b.d === '2026-11-01'),
    { ...log.before.find(b => b.d === '2026-11-05'), w: 83.7 },
    { d: '2026-11-08', w: 82.2, t: Date.parse('2026-11-08T12:00:00Z') },
    expect.objectContaining({ d: '2026-11-09', w: 81.5 }),
  ])

  await step('after-reload', async () => {
    await page.reload()
    await expect(page.getByRole('slider', { name: /Chart of \d+ readings, latest 81\.5 kg/ })).toBeVisible()
  })
}
