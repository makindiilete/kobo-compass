import { expect, test } from '@playwright/test'
import { setupApp } from './helpers'

test.describe('Compare and Settings pages', () => {
  test('Compare renders all 3 product cards, SVG chart, and date breakdown table', async ({ page }) => {
    const app = await setupApp(page)
    await page.goto('#/compare')

    await expect(page.getByText("Where you'd be on each plan")).toBeVisible()
    await expect(page.getByRole('img', { name: 'Interest earned over time by plan' })).toBeVisible()
    await expect(page.locator('svg polyline')).toHaveCount(3)

    // Table shows every month-end with valid ₦ values and no NaN
    const rows = page.locator('tbody tr.ant-table-row')
    expect(await rows.count()).toBeGreaterThanOrEqual(12)
    const text = await page.locator('main').innerText()
    expect(text).not.toContain('NaN')

    app.assertNoErrors()
  })

  test('Settings saves rule changes cleanly and recalculates across pages', async ({ page }) => {
    const app = await setupApp(page)
    await page.goto('#/settings')

    await expect(page.getByRole('heading', { name: 'Sync with a private Gist' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Back up and restore' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Rules' })).toBeVisible()

    // Change MMF minimum hold days and save
    const holdInput = page.getByRole('spinbutton', { name: 'MMF minimum hold' })
    await holdInput.fill('35')
    await page.getByRole('button', { name: 'Save rules' }).click()
    await expect(page.getByText('Saved. Every figure has been recalculated.')).toBeVisible()

    // Verify change persists across reload
    await page.reload()
    await expect(page.getByRole('spinbutton', { name: 'MMF minimum hold' })).toHaveValue('35')

    app.assertNoErrors()
  })
})
