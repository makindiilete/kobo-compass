import { expect, test } from '@playwright/test'
import { choose, setupApp } from './helpers'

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
    // Must show "Starting savings · …", NOT raw "s-start"
    await expect(editDialog).toContainText('Starting savings · ₦')
    await expect(editDialog).not.toContainText('s-start')
    await editDialog.getByRole('button', { name: 'Cancel' }).click()

    // BUG 12 regression: Move to PiggyVest must reveal "SafeLock matures on" immediately
    await page.getByRole('button', { name: 'Log what happened' }).click()
    const logDialog = page.getByRole('dialog', { name: 'What happened?' })
    await logDialog.getByText('I moved my own money').click()

    // Select PiggyVest SafeLock in the "To" dropdown
    await choose(page, logDialog.locator('.ant-select').filter({ has: page.getByLabel('To', { exact: true }) }), 'PiggyVest SafeLock')

    await expect(logDialog.getByLabel('SafeLock matures on')).toBeVisible()
    await logDialog.getByRole('button', { name: 'Cancel' }).click()

    app.assertNoErrors()
  })

  test('open a new pot, move money into it, check a balance, and delete/undo cleanly', async ({ page }) => {
    const app = await setupApp(page)
    await page.goto('#/pots')

    // Open a Fund 724 pot
    await page.getByRole('button', { name: 'Open a pot' }).click()
    const potDialog = page.getByRole('dialog', { name: 'Open a pot' })
    await potDialog.getByLabel('Name').fill('Fund 724 · Parking')
    await potDialog.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Fund 724 · Parking', { exact: true })).toBeVisible()

    // Put new money into it
    await page.getByRole('button', { name: 'Log what happened' }).click()
    const form = page.getByRole('dialog', { name: 'What happened?' })
    await form.getByText('I got paid').click()
    await choose(page, form.locator('.ant-form-item', { hasText: 'Which pay?' }).locator('.ant-select'), 'Something else')
    await form.getByLabel('What was it?').fill('Cash reserve')
    await form.getByRole('spinbutton', { name: 'How much came in, in total?' }).fill('250000')
    await choose(page, form.locator('.ant-select').filter({ has: page.getByLabel('Pot 1') }), 'Fund 724 · Parking')
    await form.getByRole('button', { name: 'Save', exact: true }).click()

    // It appears in the Transactions table with what it was for
    await expect(page.locator('tbody tr.ant-table-row', { hasText: 'Fund 724 · Parking' })).toContainText('Cash reserve')

    // A wrong balance is refused, with a reason, and changes nothing
    await page.getByRole('button', { name: 'Does GT show the same?' }).first().click()
    const check = page.getByRole('dialog', { name: 'Does GT show the same?' })
    await check.getByRole('spinbutton').fill('6000000')
    await check.getByRole('button', { name: 'Check', exact: true }).click()
    await expect(check).toContainText("It doesn't match yet")
    await expect(check).toContainText('Nothing has been changed')
    await expect(page.locator('tbody tr.ant-table-row', { hasText: 'Balance check' })).toHaveCount(0)

    // ₦5,000,000 plus 17 days at 17% is about ₦5,039,589: GT showing nearly that is a match
    await check.getByRole('spinbutton').fill('5039500')
    await check.getByRole('button', { name: 'Check', exact: true }).click()
    await expect(check).toContainText('It matches')
    await check.getByRole('button', { name: 'Done' }).click()
    await expect(page.locator('tbody tr.ant-table-row', { hasText: 'Balance check' })).toBeVisible()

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
