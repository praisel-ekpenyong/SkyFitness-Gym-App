/**
 * @param {{
 *   page: import('@playwright/test').Page,
 *   go: (hash: string) => Promise<void>,
 *   step: (label: string, fn: () => Promise<unknown>) => Promise<void>,
 *   expect: import('@playwright/test').Expect,
 * }} drive
 */
export default async ({ page, go, step, expect }) => {
  await step('plan', () => go('/plan/routines'))
  await step('print', async () => {
    await page.evaluate(() => {
      new MutationObserver((records, observer) => {
        const frame = records.flatMap(r => [...r.addedNodes]).find(node => node instanceof HTMLIFrameElement)
        const heading = frame?.contentDocument?.querySelector('h1')
        if (!heading) return
        document.body.dataset.printedHeadingSize = getComputedStyle(heading).fontSize
        observer.disconnect()
      }).observe(document.body, { childList: true })
    })
    await page.getByRole('button', { name: 'Share or import' }).click()
    await page.getByRole('button', { name: 'Print / Save as PDF' }).click()
    await expect(page.locator('body')).toHaveAttribute('data-printed-heading-size', '27px')
  })
}
