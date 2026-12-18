import { expect, test } from '@playwright/test'
import { decemberScenarioState, setupApp } from './helpers'

test.describe('Plan page — Monthly Statement Cards', () => {
  test('all 3 products render monthly statement cards with Exact match and zero NaN', async ({ page }) => {
    const app = await setupApp(page)
    await page.goto('#/plan')

    for (const product of ['GT MMF · Quarterly', 'GT Fund 724', 'PiggyVest SafeLock']) {
      const planSelect = page.locator('.ant-select').first()
      await planSelect.click()
      await page.locator('.ant-select-dropdown:visible').getByTitle(product, { exact: true }).click()

      await expect(page.getByText(`${product} plan`)).toBeVisible()

      const cards = page.locator('[data-month]')
      const count = await cards.count()
      expect(count).toBeGreaterThanOrEqual(12)

      // Every month card must reconcile with Exact match
      for (let i = 0; i < count; i += 1) {
        const card = cards.nth(i)
        await expect(card).toContainText('Exact match')
        const txt = await card.innerText()
        expect(txt).not.toContain('NaN')
        expect(txt).not.toContain('undefined')
      }
    }

    app.assertNoErrors()
  })

  test('cancelling Dec savings splits 13th month savings cleanly (₦700k MMF + ₦300k Fund 724), cancelling 13th month flags shortfall, and Restore clears it', async ({ page }) => {
    const app = await setupApp(page, { state: decemberScenarioState() })
    await page.goto('#/plan')

    const decCard = page.locator('[data-month="2026-12"]')
    const janCard = page.locator('[data-month="2027-01"]')
    await expect(decCard).toBeVisible()
    await expect(janCard).toBeVisible()

    // Holiday money back note explains after 2:00pm (never "non-working day")
    await expect(decCard).toContainText('after 2:00pm')
    await expect(decCard).not.toContainText('non-working day')

    // 1. Cancel December savings — modal requires a reason, saves it, and displays it on the cancelled row
    await decCard.getByRole('button', { name: 'Cancel December savings' }).click()
    const cancelDecDialog = page.getByRole('dialog', { name: 'Cancel December savings?' })
    await expect(cancelDecDialog).toBeVisible()
    // Trying to submit without a reason shows validation error and stays open
    await cancelDecDialog.getByRole('button', { name: 'Cancel it' }).click()
    await expect(cancelDecDialog.getByText('Add a short reason so you remember why')).toBeVisible()
    await cancelDecDialog.getByLabel('Why are you cancelling this?').fill('Used for holiday expenses')
    await cancelDecDialog.getByRole('button', { name: 'Cancel it' }).click()

    // December savings stays inside Dec 2026 as Cancelled with the saved reason and Restore button
    await expect(decCard).toContainText('December savings')
    await expect(decCard).toContainText('Cancelled: Used for holiday expenses')
    await expect(decCard.getByRole('button', { name: 'Restore December savings' })).toBeVisible()

    // 13th month savings move now explicitly explains the split: GT MMF ₦700,000 + Fund 724 ₦300,000 for School fees
    await expect(decCard).toContainText('Split 13th month savings (₦1,000,000)')
    await expect(decCard).toContainText('GT MMF: ₦700,000')
    await expect(decCard).toContainText('Fund 724: ₦300,000')
    await expect(decCard).toContainText('School fees')

    // Both months stay Exact match and internal dividend/maturity moves explain ₦0 new cash
    await expect(decCard).toContainText('Exact match')
    await expect(decCard).toContainText('already in Interest above')
    await expect(janCard).toContainText('Exact match')
    await expect(janCard).toContainText('already in Opening balance')

    // 2. Also cancel 13th month savings → Jan 2027 immediately flags Shortfall on School fees
    await decCard.getByRole('button', { name: 'Cancel 13th month savings' }).click()
    const cancelBonusDialog = page.getByRole('dialog', { name: 'Cancel 13th month savings?' })
    await cancelBonusDialog.getByLabel('Why are you cancelling this?').fill('Bonus deferred to Q1')
    await cancelBonusDialog.getByRole('button', { name: 'Cancel it' }).click()
    await expect(decCard).toContainText('Cancelled: Bonus deferred to Q1')
    await expect(janCard).toContainText('Shortfall')
    await expect(janCard).toContainText('Action needed')

    // 3. Restore December savings → Shortfall disappears, cancel reason clears, and both months reconcile again
    await decCard.getByRole('button', { name: 'Restore December savings' }).click()
    await expect(decCard).not.toContainText('Cancelled: Used for holiday expenses')
    await expect(janCard).not.toContainText('Shortfall')
    await expect(janCard).toContainText('Exact match')

    app.assertNoErrors()
  })

  test('filters (All months, To do, With bills), Expand/Collapse all, Add move inside a month, and Undo work cleanly', async ({ page }) => {
    const app = await setupApp(page)
    await page.goto('#/plan')

    // Filter to With bills
    await page.getByText('With bills', { exact: true }).click()
    const billMonths = await page.locator('[data-month]').count()
    expect(billMonths).toBeGreaterThanOrEqual(2)
    expect(billMonths).toBeLessThan(12)

    // Back to All months and test Collapse all / Expand all
    await page.getByText('All months', { exact: true }).click()
    await page.getByRole('button', { name: 'Expand all' }).click()
    await expect(page.getByRole('button', { name: 'Collapse all' })).toBeVisible()
    await page.getByRole('button', { name: 'Collapse all' }).click()
    await expect(page.getByRole('button', { name: 'Expand all' })).toBeVisible()

    // Expand Dec 2026 and add a move directly inside it via the "+ Add" button
    const decCard = page.locator('[data-month="2026-12"]')
    await decCard.getByRole('button', { name: /Expand Dec 2026/ }).click()
    await decCard.getByRole('button', { name: /Add/ }).click()

    const dialog = page.getByRole('dialog', { name: 'Add a planned move' })
    await dialog.getByLabel('Name').fill('Laptop upgrade')
    await dialog.getByRole('spinbutton', { name: 'Amount' }).fill('450000')
    await dialog.getByRole('button', { name: 'Save and recalculate' }).click()

    await expect(decCard).toContainText('Laptop upgrade')

    // Undo removes it
    await page.getByRole('button', { name: 'Undo last change' }).click()
    await expect(decCard).not.toContainText('Laptop upgrade')

    app.assertNoErrors()
  })

  test('Rates and Holidays cards support adding and deleting entries cleanly', async ({ page }) => {
    const app = await setupApp(page)
    await page.goto('#/plan')

    // Add a new MMF rate
    await page.getByRole('button', { name: 'New rate' }).first().click()
    const rateDialog = page.getByRole('dialog', { name: 'Add a rate' })
    await rateDialog.getByRole('spinbutton', { name: 'Yearly rate' }).fill('18.5')
    await rateDialog.getByRole('button', { name: 'Save and recalculate' }).click()
    await expect(page.getByText('18.5%', { exact: true }).first()).toBeVisible()

    // Add a custom non-working day and then delete it
    await page.getByRole('button', { name: 'Add a day' }).click()
    const holDialog = page.getByRole('dialog', { name: 'Add a non-working day' })
    await holDialog.getByRole('textbox', { name: /Date/ }).click()
    await page.locator('.ant-picker-dropdown:visible .ant-picker-cell-in-view', { hasText: /^23$/ }).click()
    await holDialog.getByLabel('Name').fill('Special Bank Holiday')
    await holDialog.getByRole('button', { name: 'Save and recalculate' }).click()
    await expect(page.getByText('Special Bank Holiday')).toBeVisible()

    const holRow = page.locator('div').filter({ hasText: 'Special Bank Holiday' }).filter({ has: page.getByRole('button', { name: 'Remove day' }) }).last()
    await holRow.getByRole('button', { name: 'Remove day' }).click()
    await page.locator('.ant-popover:visible').getByRole('button', { name: 'OK' }).click()
    await expect(page.getByText('Special Bank Holiday')).toHaveCount(0)

    app.assertNoErrors()
  })
})
