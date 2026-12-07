// Search the catalogue, star a favourite, and create a custom exercise that then shows up in search.
// Seed: demo (favourites are barbell bench press and barbell full squat).
export default async ({ page, go, step, state, expect }) => {
  await step('library', () => go('/library'))
  const before = await state('before')
  const search = page.getByRole('textbox', { name: 'Search exercises' })

  await step('search-bench', async () => {
    await search.fill('close-grip bench')
    await expect(page.getByRole('button', { name: 'barbell close-grip bench press' })).toBeVisible()
  })
  await step('favourite', async () => {
    const row = page.getByRole('button', { name: 'barbell close-grip bench press' })
    await row.getByRole('button', { name: 'Add to favorites' }).click()
    await expect(row.getByRole('button', { name: 'Remove from favorites' })).toBeVisible()
    await expect(page.getByRole('button', { name: `Favorites (${before.local.favorites.length + 1})` })).toBeVisible()
  })

  const form = page.getByRole('dialog', { name: 'Create your own exercise' })
  await step('create-custom', async () => {
    await search.fill('')
    await page.getByRole('button', { name: /^Create your own exercise/ }).click()
    await form.getByRole('textbox', { name: 'Exercise name' }).fill('Verify Sled Push')
    await form.getByRole('button', { name: 'Quads', exact: true }).first().click()
    await form.getByRole('button', { name: 'Create exercise' }).click()
    await expect(form).toBeHidden()
  })
  const after = await state('after')
  expect(after.storesAgree).toBe(true)
  expect(after.local.favorites.length).toBe(before.local.favorites.length + 1)
  expect(after.local.customEx).toEqual([expect.objectContaining({ n: 'Verify Sled Push', tg: 'quadriceps', custom: true })])

  await step('custom-in-search', async () => {
    await go('/library')
    await search.fill('verify sled')
    await expect(page.getByRole('button', { name: /Verify Sled Push/i }).first()).toBeVisible()
  })
}
