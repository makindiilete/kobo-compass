import { expect, test } from '@playwright/test'
import { setupApp } from './helpers'

test.describe('What-if mode end-to-end', () => {
  test('shows live diffs on Today and Monthly Statement Cards, blocks real money, supports multi-action series rename, and Apply/Undo works in one step', async ({ page }) => {
    const app = await setupApp(page)
    await page.goto('#/plan')

    // Start What-if from sidebar
    await page.getByRole('button', { name: 'What if…' }).click()
    const drawer = page.getByRole('dialog', { name: /What if/ })
    await expect(drawer).toBeVisible()

    // Add +₦100,000 monthly savings from current month (Dec 2026)
    await drawer.getByRole('spinbutton', { name: 'Extra to save each month' }).fill('100000')
    await drawer.getByRole('button', { name: 'Try it' }).click()
    await expect(drawer.getByText(/Save ₦100,000 more a month/)).toBeVisible()
    await expect(drawer.getByText('What changes')).toBeVisible()

    // Close drawer, inspect Plan page: What-if banner visible + struck-through ₦400,000 beside +₦500,000 in Dec 2026
    await drawer.locator('button.ant-drawer-close').click()
    await expect(page.getByText(/What if… · every figure shows this trial/)).toBeVisible()

    const decCard = page.locator('[data-month="2026-12"]')
    await expect(decCard).toContainText('₦400,000')
    await expect(decCard).toContainText('+₦500,000')

    // Edit a series flow's name while in What-if (verifies multi-action dispatch in What-if doesn't drop earlier steps)
    const janCard = page.locator('[data-month="2027-01"]')
    await janCard.getByRole('button', { name: 'Change Monthly savings' }).click()
    const flowDialog = page.getByRole('dialog', { name: 'Change a planned move' })
    await flowDialog.getByLabel('Name').fill('Salary savings')
    await flowDialog.getByRole('button', { name: 'Save and recalculate' }).click()

    // Expand all months: ALL monthly savings items must now say "Salary savings", none "Monthly savings"
    await page.getByRole('button', { name: 'Expand all' }).click()
    await expect(page.getByText('Monthly savings', { exact: true })).toHaveCount(0)
    expect(await page.getByText('Salary savings', { exact: true }).count()).toBeGreaterThanOrEqual(5)

    // Navigate to Today: real money Save button is disabled in What-if mode
    await page.getByRole('link', { name: 'Today' }).click()
    await expect(page.getByRole('heading', { name: 'What changes' })).toBeVisible()
    await page.getByRole('button', { name: 'Log a transaction' }).click()
    const txnDialog = page.getByRole('dialog', { name: 'Log a transaction' })
    await expect(txnDialog.getByText('A what-if trial is on')).toBeVisible()
    await expect(txnDialog.getByRole('button', { name: 'Save and recalculate' })).toBeDisabled()
    await txnDialog.getByRole('button', { name: 'Cancel' }).click()

    // Apply What-if from the banner
    await page.getByRole('button', { name: 'Apply to my plan' }).click()
    await page.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(page.getByText(/What if… · every figure shows this trial/)).toHaveCount(0)

    // Go back to Plan: renamed rows persisted, and ONE Undo reverses the entire What-if!
    await page.getByRole('link', { name: 'Plan' }).click()
    await expect(page.locator('[data-month="2027-01"]')).toContainText('Salary savings')
    await page.getByRole('button', { name: 'Undo last change' }).click()
    await expect(page.locator('[data-month="2027-01"]')).toContainText('Monthly savings')
    await expect(page.locator('[data-month="2027-01"]')).not.toContainText('Salary savings')

    app.assertNoErrors()
  })

  test('Discard drops every trial edit cleanly', async ({ page }) => {
    const app = await setupApp(page)
    await page.goto('#/today')

    await page.getByRole('button', { name: 'What if…' }).click()
    const drawer = page.getByRole('dialog', { name: /What if/ })
    await drawer.getByText('Out once', { exact: true }).click()
    await drawer.getByRole('spinbutton', { name: 'Money out, once' }).fill('900000')
    await drawer.getByLabel('Name').fill('Test trip')
    await drawer.getByRole('button', { name: 'Try it' }).click()
    await expect(drawer.getByText(/Test trip/)).toBeVisible()

    await drawer.getByRole('button', { name: 'Discard' }).click()
    await expect(page.getByText(/What if… · every figure shows this trial/)).toHaveCount(0)

    app.assertNoErrors()
  })
})
