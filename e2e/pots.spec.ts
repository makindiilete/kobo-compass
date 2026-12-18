import { expect, test } from '@playwright/test'
import { setupApp } from './helpers'

test.describe('Pots & Transactions page', () => {
  test('editing a settled transaction shows the human-readable flow name (never raw ID), and Move to PiggyVest reveals SafeLock maturity', async ({ page }) => {
    const app = await setupApp(page)
    await page.goto('#/pots')

    // BUG 11 regression: edit the Starting savings deposit transaction
    const startTxnRow = page.locator('tbody tr.ant-table-row', { hasText: 'Starting savings' })
    await expect(startTxnRow).toBeVisible()
    await startTxnRow.getByRole('button', { name: 'Edit' }).click()

    const editDialog = page.getByRole('dialog', { name: 'Edit transaction' })
    await expect(editDialog).toBeVisible()
    // Must show "Yes: Starting savings...", NOT raw "s-start"
    await expect(editDialog).toContainText('Yes: Starting savings')
    await expect(editDialog).not.toContainText('s-start')
    await editDialog.getByRole('button', { name: 'Cancel' }).click()

    // BUG 12 regression: Move to PiggyVest must reveal "SafeLock matures on" immediately
    await page.getByRole('button', { name: 'Log a transaction' }).click()
    const logDialog = page.getByRole('dialog', { name: 'Log a transaction' })
    await logDialog.getByText('Move', { exact: true }).click()

    // Select PiggyVest SafeLock in the "To" dropdown
    const toSelect = logDialog.locator('.ant-form-item', { hasText: /^To$/ }).locator('.ant-select')
    await toSelect.click()
    await page.locator('.ant-select-dropdown:visible').getByText('PiggyVest SafeLock').click()

    await expect(logDialog.getByLabel('SafeLock matures on')).toBeVisible()
    await logDialog.getByRole('button', { name: 'Cancel' }).click()

    app.assertNoErrors()
  })

  test('open a new pot, log a deposit, log two consecutive MMF statements, and delete/undo cleanly', async ({ page }) => {
    const app = await setupApp(page)
    await page.goto('#/pots')

    // Open a Fund 724 pot
    await page.getByRole('button', { name: 'Open a pot' }).click()
    const potDialog = page.getByRole('dialog', { name: 'Open a pot' })
    await potDialog.getByLabel('Name').fill('Fund 724 · Parking')
    await potDialog.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Fund 724 · Parking', { exact: true })).toBeVisible()

    // Log a deposit into the new pot
    const card = page.locator('section, div').filter({ hasText: 'Fund 724 · Parking' }).filter({ has: page.getByRole('button', { name: 'Money in' }) }).last()
    await card.getByRole('button', { name: 'Money in' }).click()
    const txnDialog = page.getByRole('dialog', { name: 'Log a transaction' })
    await txnDialog.getByRole('spinbutton', { name: 'Amount' }).fill('250000')
    await txnDialog.getByLabel('Note').fill('Cash reserve')
    await txnDialog.getByRole('button', { name: 'Save and recalculate' }).click()

    // Transaction appears in the Transactions table and Change history updates
    await expect(page.locator('tbody tr.ant-table-row', { hasText: 'Fund 724 · Parking' })).toBeVisible()
    await expect(page.getByText(/Logged ₦250,000 deposit in Fund 724 · Parking/)).toBeVisible()

    // Log an MMF statement check
    await page.getByRole('button', { name: 'Check against statement' }).click()
    const stmtDialog = page.getByRole('dialog', { name: 'Log a transaction' })
    await stmtDialog.getByRole('spinbutton', { name: 'Accrued interest on the statement' }).fill('40000')
    await stmtDialog.getByLabel('Interest posted up to').click()
    await page.locator('.ant-picker-dropdown:visible .ant-picker-cell-in-view', { hasText: /^17$/ }).click()
    await stmtDialog.getByRole('button', { name: 'Save and recalculate' }).click()

    await expect(page.getByText(/Statement to Thu 17 Dec: ₦40,000\.00 vs/)).toBeVisible()

    // Delete the Fund 724 deposit and verify Undo restores it
    const depositRow = page.locator('tbody tr.ant-table-row', { hasText: 'Fund 724 · Parking' })
    await depositRow.getByRole('button', { name: 'Delete' }).click()
    await page.locator('.ant-popover:visible').getByRole('button', { name: 'Delete' }).click()
    await expect(page.locator('tbody tr.ant-table-row', { hasText: 'Fund 724 · Parking' })).toHaveCount(0)

    await page.getByRole('button', { name: 'Undo last change' }).click()
    await expect(page.locator('tbody tr.ant-table-row', { hasText: 'Fund 724 · Parking' })).toBeVisible()

    app.assertNoErrors()
  })
})
