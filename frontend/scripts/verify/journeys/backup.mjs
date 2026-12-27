import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
export default async ({ page, context, base, go, step, check, state, expect, out }) => {
  await step('settings', () => go('/settings'))
  const before = await state('before')
  const file = join(out, 'exported-backup.json')

  await step('export', async () => {
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Back up now' }).click()
    await (await download).saveAs(file)
    await expect(page.getByText('Backup saved')).toBeVisible()
  })
  const exported = JSON.parse(readFileSync(file, 'utf8'))
  expect(exported.workouts.length).toBe(before.local.workouts.length)
  expect(exported.bodyweight.length).toBe(before.local.bodyweight.length)

  await step('reset', async () => {
    await page.getByRole('button', { name: 'Reset everything' }).click()
    await page.getByRole('alertdialog', { name: 'Reset everything?' }).getByRole('button', { name: 'Delete everything' }).click()
    await expect(page.getByText('All data reset')).toBeVisible()
  })
  await check('reset-lands-on-home', () => expect(page).toHaveURL(/#\/home$/, { timeout: 3000 }))
  const wiped = await state('after-reset')
  expect(wiped.storesAgree).toBe(true)
  expect(wiped.local.workouts).toEqual([])
  expect(wiped.local.bodyweight).toEqual([])

  await step('import', async () => {
    await go('/settings')
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Restore a backup' }).click()
    await (await chooser).setFiles(file)
    await page.getByRole('alertdialog', { name: 'Restore this backup?' }).getByRole('button', { name: 'Restore' }).click()
  })
  const restored = await state('after-import')
  expect(restored.storesAgree).toBe(true)
  expect(restored.local.workouts.length).toBe(before.local.workouts.length)
  expect(restored.local.bodyweight.length).toBe(before.local.bodyweight.length)
  expect(restored.local.routines.map(r => r.name)).toEqual(before.local.routines.map(r => r.name))

  await step('history-restored', async () => {
    await go('/history')
    await expect(page.locator('.line .day')).toHaveCount(before.local.workouts.length)
  })

  await step('import-over-a-log', async () => {
    await go('/settings')
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Restore a backup' }).click()
    await (await chooser).setFiles(file)
    const count = `${before.local.workouts.length} workouts, last 6 Nov 2026`
    const dialog = page.getByRole('alertdialog', { name: 'Restore this backup?' })
    await expect(dialog).toContainText(`On this device: ${count}`)
    await expect(dialog).toContainText(`In the file: ${count}`)
  })
  await step('keep-the-log', () => page.getByRole('button', { name: 'Cancel' }).click())
  expect((await state('after-cancel')).local.workouts.length).toBe(before.local.workouts.length)

  const strongCsv = (day, exercise) => [
    'Date,Workout Name,Exercise Name,Set Order,Weight,Reps,Seconds,RPE',
    `2026-01-${day} 18:00:00,Imported Push,${exercise},1,60,10,0,7.5`,
    `2026-01-${day} 18:00:00,Imported Push,${exercise},2,60,8,0,7`,
  ].join('\n')
  const strongViaNav = join(out, 'strong-import-via-nav.csv')
  const strongDirect = join(out, 'strong-import-direct.csv')
  writeFileSync(strongViaNav, strongCsv('12', 'Bench Press (Barbell)'))
  writeFileSync(strongDirect, strongCsv('13', 'Squat (Barbell)'))

  await step('import-app-settings', async () => {
    await go('/plan')
    await page.getByRole('button', { name: 'Settings' }).click()
    await expect(page).toHaveURL(/#\/settings$/)
  })
  await step('import-app-preview', async () => {
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: /Import from another app/ }).click()
    await (await chooser).setFiles(strongViaNav)
    await expect(page.getByRole('heading', { name: 'Import from Strong' })).toBeVisible()
  })
  await step('import-app-confirm', async () => {
    await page.getByRole('dialog', { name: 'Import from Strong' }).getByRole('button', { name: 'Import' }).click()
    await expect(page.getByText('1 workout imported')).toBeVisible()
  })
  await check('import-app-ends-on-settings', () => expect(page).toHaveURL(/#\/settings$/, { timeout: 3000 }))
  const afterAppImport = await state('after-app-import')
  expect(afterAppImport.storesAgree).toBe(true)
  expect(afterAppImport.local.workouts.length).toBe(restored.local.workouts.length + 1)

  const direct = await context.newPage()
  await direct.goto(base + '#/settings')
  await direct.getByRole('heading', { level: 1, name: 'Settings' }).waitFor()
  const directChooser = direct.waitForEvent('filechooser')
  await direct.getByRole('button', { name: /Import from another app/ }).click()
  await (await directChooser).setFiles(strongDirect)
  await expect(direct.getByRole('heading', { name: 'Import from Strong' })).toBeVisible()
  await direct.screenshot({ path: join(out, 'import-app-direct-preview.png') })
  writeFileSync(join(out, 'import-app-direct-preview.aria.yml'), await direct.locator('body').ariaSnapshot())
  await direct.getByRole('dialog', { name: 'Import from Strong' }).getByRole('button', { name: 'Import' }).click()
  await expect(direct.getByText('1 workout imported')).toBeVisible()
  await check('import-app-direct-ends-on-settings', () => expect(direct).toHaveURL(/#\/settings$/, { timeout: 3000 }))
  await direct.screenshot({ path: join(out, 'import-app-direct-confirm.png') })
  writeFileSync(join(out, 'import-app-direct-confirm.aria.yml'), await direct.locator('body').ariaSnapshot())
  await direct.close()
  const afterDirectImport = await state('after-app-import-direct')
  expect(afterDirectImport.storesAgree).toBe(true)
  expect(afterDirectImport.local.workouts.length).toBe(restored.local.workouts.length + 2)
}
