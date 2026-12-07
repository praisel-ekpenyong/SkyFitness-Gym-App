// Export a backup from Settings, reset everything, import the exported file, and confirm the log is back.
// Seed: demo (39 workouts). The exported file is kept as evidence.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
export default async ({ page, go, step, check, state, expect, out }) => {
  await step('settings', () => go('/settings'))
  const before = await state('before')
  const file = join(out, 'exported-backup.json')

  await step('export', async () => {
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export backup (JSON)' }).click()
    await (await download).saveAs(file)
    await expect(page.getByText('Backup exported')).toBeVisible()
  })
  const exported = JSON.parse(readFileSync(file, 'utf8'))
  expect(exported.workouts.length).toBe(before.local.workouts.length)
  expect(exported.bodyweight.length).toBe(before.local.bodyweight.length)

  await step('reset', async () => {
    await page.getByRole('button', { name: 'Reset everything' }).click()
    await page.getByRole('alertdialog', { name: 'Reset everything?' }).getByRole('button', { name: 'Delete everything' }).click()
    await expect(page.getByText('All data reset')).toBeVisible()
  })
  // Settings asks to go Home after a reset; a sheet's closing rewind can undo navigation (see Gotchas).
  await check('reset-lands-on-home', () => expect(page).toHaveURL(/#\/home$/, { timeout: 3000 }))
  const wiped = await state('after-reset')
  expect(wiped.storesAgree).toBe(true)
  expect(wiped.local.workouts).toEqual([])
  expect(wiped.local.bodyweight).toEqual([])

  await step('import', async () => {
    await go('/settings')
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Import backup' }).click()
    await (await chooser).setFiles(file)
    await page.getByRole('alertdialog', { name: 'Import backup?' }).getByRole('button', { name: 'Import' }).click()
  })
  const restored = await state('after-import')
  expect(restored.storesAgree).toBe(true)
  expect(restored.local.workouts.length).toBe(before.local.workouts.length)
  expect(restored.local.bodyweight.length).toBe(before.local.bodyweight.length)
  expect(restored.local.routines.map(r => r.name)).toEqual(before.local.routines.map(r => r.name))

  await step('history-restored', async () => {
    await go('/history')
    await expect(page.getByText(`${before.local.workouts.length} workouts`)).toBeVisible()
  })
}
