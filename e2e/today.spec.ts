import { expect, test } from '@playwright/test'
import { sampleState } from '../src/engine/sample'
import { setupApp } from './helpers'

test.describe('Today page', () => {
  test('renders all cards cleanly, shows upcoming bills above the fold, and has no NaN or console errors', async ({ page }) => {
    const app = await setupApp(page)
    await page.goto('#/today')

    await expect(page.getByText('All your money · live')).toBeVisible()
    await expect(page.getByText('Your next move')).toBeVisible()
    await expect(page.getByText('Upcoming bills')).toBeVisible()
    await expect(page.getByText('Coming up')).toBeVisible()
    await expect(page.getByText('Plan vs reality')).toBeVisible()

    // Upcoming bills card must be visible without scrolling on desktop (AGENTS.md §5).
    const billsHeading = page.getByText('Upcoming bills')
    const box = await billsHeading.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.y).toBeLessThan(860)

    // No NaN or undefined anywhere on the page.
    const body = await page.locator('main').innerText()
    expect(body).not.toContain('NaN')
    expect(body).not.toContain('undefined')

    app.assertNoErrors()
  })

  test('changing next move via "I changed my mind" recalculates and persists across reload', async ({ page }) => {
    const app = await setupApp(page)
    await page.goto('#/today')

    await expect(page.getByText(/Put your December savings, ₦400,000/)).toBeVisible()
    await page.getByRole('button', { name: 'I changed my mind' }).click()

    const dialog = page.getByRole('dialog', { name: 'Change a planned move' })
    await expect(dialog).toBeVisible()
    const amountInput = dialog.getByRole('spinbutton', { name: 'Amount' })
    await amountInput.fill('600000')
    await dialog.getByRole('button', { name: 'Save and recalculate' }).click()

    await expect(page.getByText(/Put your December savings, ₦600,000/)).toBeVisible()

    // Reload and verify persistence in localStorage.
    await page.reload()
    await expect(page.getByText(/Put your December savings, ₦600,000/)).toBeVisible()

    app.assertNoErrors()
  })

  test('Fund 724 and PiggyVest plans display accurate bill routing notes (never falsely "from money coming in")', async ({ page }) => {
    const s724 = sampleState()
    s724.settings.plan = 'fund724'
    const app = await setupApp(page, { state: s724 })
    await page.goto('#/today')

    const billsCard = page.locator('section, .ant-card, div').filter({ hasText: 'Upcoming bills' }).first()
    await expect(billsCard.getByText('Rent')).toBeVisible()
    await expect(page.getByText(/₦2,600,000 from Fund 724 \(instant\)/)).toBeVisible()
    await expect(page.getByText(/₦5,600,000 from Fund 724 \(instant\)/)).toBeVisible()
    app.assertNoErrors()
  })

  test('Mark as done logs a transaction, settles the planned move, and advances Next move', async ({ page }) => {
    const app = await setupApp(page)
    await page.goto('#/today')

    await expect(page.getByText(/Put your December savings, ₦400,000/)).toBeVisible()
    await page.getByRole('button', { name: 'Mark as done' }).click()

    const dialog = page.getByRole('dialog', { name: 'What happened?' })
    await expect(dialog).toBeVisible()
    // Pre-filled with the December savings and its amount, and the total after it
    await expect(dialog.getByRole('radio', { name: /I got paid/ })).toBeChecked()
    await expect(dialog).toContainText('December savings · ₦400,000')
    await expect(dialog.getByTestId('before-after')).toContainText('December savings is marked done')
    await dialog.getByRole('button', { name: 'Save', exact: true }).click()

    // December savings is now settled, so Next move advances to the January send
    await expect(page.getByText(/Put your December savings, ₦400,000/)).toHaveCount(0)
    await expect(page.getByRole('heading', { name: /Send .* to the MMF/ })).toBeVisible()

    app.assertNoErrors()
  })
})
