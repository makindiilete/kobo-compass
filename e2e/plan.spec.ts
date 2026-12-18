import { expect, test } from '@playwright/test'
import { decemberScenarioState, parseShortDateWithYear, setupApp } from './helpers'

test.describe('Plan page', () => {
  test('all 3 products keep strictly chronological dates, no "Planned" tags, and no bogus "moved from same date"', async ({ page }) => {
    const app = await setupApp(page)
    await page.goto('#/plan')

    for (const product of ['GT MMF · Quarterly', 'GT Fund 724', 'PiggyVest SafeLock']) {
      // Switch plan in the Rates and rules card
      const planSelect = page.locator('.ant-select').first()
      await planSelect.click()
      await page.locator('.ant-select-dropdown:visible').getByTitle(product, { exact: true }).click()

      await expect(page.getByText(`${product} plan`)).toBeVisible()

      const rows = page.locator('tbody tr.ant-table-row')
      const count = await rows.count()
      expect(count).toBeGreaterThan(5)

      let prevTime = 0
      for (let i = 0; i < count; i += 1) {
        const row = rows.nth(i)
        const dateCell = await row.locator('td').nth(0).innerText()
        const statusCell = await row.locator('td').nth(5).innerText()

        // No "Planned" tag allowed
        expect(statusCell.trim()).not.toBe('Planned')

        // Dates strictly non-decreasing
        const t = parseShortDateWithYear(dateCell)
        expect(t, `${product} row ${i} ("${dateCell}") out of order`).toBeGreaterThanOrEqual(prevTime)
        prevTime = t

        // If a "moved from ..." subtitle is shown, its date must differ from the row's own date
        const movedMatch = dateCell.match(/moved from ([A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2})/)
        if (movedMatch) {
          const ownDate = dateCell.split('\n')[0]
          expect(ownDate).not.toContain(movedMatch[1])
        }
      }
    }

    app.assertNoErrors()
  })

  test('cancelling December savings keeps it at 24 Dec, does not rewrite past 8 Dec deposit, and keeps School fees on 2 Jan', async ({ page }) => {
    const app = await setupApp(page, { state: decemberScenarioState() })
    await page.goto('#/plan')

    // Row for Holiday money back (logged Mon 7 Dec at 16:30) must sit on Tue 8 Dec with "after 2:00pm", NOT "non-working day"
    const retRow = page.locator('tbody tr.ant-table-row', { hasText: 'Holiday money back' })
    await expect(retRow).toBeVisible()
    await expect(retRow.locator('td').nth(0)).toContainText('Tue 8 Dec 2026')
    await expect(retRow.locator('td').nth(0)).toContainText('moved from Mon 7 Dec · after 2:00pm')
    await expect(retRow.locator('td').nth(0)).not.toContainText('non-working day')

    // Cancel December savings
    const decRow = page.locator('tbody tr.ant-table-row', { hasText: 'Thu 24 Dec 2026' })
    await expect(decRow).toBeVisible()
    await expect(decRow).toContainText('December savings')
    await decRow.getByRole('button', { name: 'Cancel' }).click()
    await page.getByRole('button', { name: 'Cancel it' }).click()

    // 1. December savings stays visible right at Thu 24 Dec 2026 as Cancelled (doesn't teleport away)
    const cancelledDec = page.locator('tbody tr.ant-table-row', { hasText: 'Thu 24 Dec 2026' })
    await expect(cancelledDec).toBeVisible()
    await expect(cancelledDec).toContainText('December savings')
    await expect(cancelledDec.locator('td').nth(5)).toContainText('Cancelled')

    // 2. Completed 8 Dec deposit is NEVER retroactively split or diverted
    await expect(retRow).toContainText('₦1,000,000')
    await expect(retRow).not.toContainText('₦700,000')

    // 3. School fees stays on Sat 2 Jan 2027 (AFTER Thu 31 Dec 2026), NEVER yanked to Tue 8 Dec!
    const feesRow = page.locator('tbody tr.ant-table-row', { hasText: 'School fees' })
    await expect(feesRow).toBeVisible()
    await expect(feesRow.locator('td').nth(0)).toContainText('Sat 2 Jan 2027')
    await expect(feesRow).not.toContainText('Tue 8 Dec')

    // 4. Every row in the table remains strictly date-ordered AND balances move in the right direction:
    //    8 Dec < 31 Dec (+1M bonus), and 2 Jan (-300k fees) < 31 Dec!
    const parseNaira = (txt: string) => Number(txt.replace(/[^0-9-]/g, ''))
    const bal8Dec = parseNaira(await retRow.locator('td').nth(4).innerText())
    const bonusRow = page.locator('tbody tr.ant-table-row', { hasText: '13th month savings' })
    const bal31Dec = parseNaira(await bonusRow.locator('td').nth(4).innerText())
    const bal2Jan = parseNaira(await feesRow.locator('td').nth(4).innerText())
    expect(bal31Dec).toBeGreaterThan(bal8Dec + 1_000_000)
    expect(bal2Jan).toBeLessThan(bal31Dec)
    expect(bal31Dec - bal2Jan).toBeGreaterThan(250_000)
    expect(bal31Dec - bal2Jan).toBeLessThan(310_000)

    const allRows = page.locator('tbody tr.ant-table-row')
    const n = await allRows.count()
    let prev = 0
    for (let i = 0; i < n; i += 1) {
      const txt = await allRows.nth(i).locator('td').nth(0).innerText()
      const ts = parseShortDateWithYear(txt)
      expect(ts).toBeGreaterThanOrEqual(prev)
      prev = ts
    }

    // 5. Restore brings December savings back cleanly
    await cancelledDec.getByRole('button', { name: 'Restore' }).click()
    await expect(page.locator('tbody tr.ant-table-row', { hasText: 'Thu 24 Dec 2026' }).locator('td').nth(5)).toContainText('To do')

    app.assertNoErrors()
  })

  test('Rates and Holidays cards support adding, toggling, and deleting entries cleanly', async ({ page }) => {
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

  test('filters (Money in, Money out, Interest), Add move, and Undo work cleanly', async ({ page }) => {
    const app = await setupApp(page)
    await page.goto('#/plan')

    // Filter switching
    await page.getByText('Money out', { exact: true }).click()
    await expect(page.locator('tbody tr.ant-table-row', { hasText: 'Rent' })).toBeVisible()
    await expect(page.locator('tbody tr.ant-table-row', { hasText: 'MMF dividend' })).toHaveCount(0)

    await page.getByText('Interest', { exact: true }).click()
    await expect(page.locator('tbody tr.ant-table-row', { hasText: 'MMF dividend' }).first()).toBeVisible()
    await expect(page.locator('tbody tr.ant-table-row', { hasText: 'Rent' })).toHaveCount(0)

    await page.getByText('All', { exact: true }).click()

    // Add a new planned move
    await page.getByRole('button', { name: 'Add a planned move' }).click()
    const dialog = page.getByRole('dialog', { name: 'Add a planned move' })
    await dialog.getByLabel('Name').fill('Laptop upgrade')
    await dialog.getByRole('spinbutton', { name: 'Amount' }).fill('450000')
    await dialog.getByLabel('Due on').click()
    await page.locator('.ant-picker-dropdown:visible .ant-picker-cell-in-view', { hasText: /^28$/ }).click()
    await dialog.getByRole('button', { name: 'Save and recalculate' }).click()

    await expect(page.locator('tbody tr.ant-table-row', { hasText: 'Laptop upgrade' })).toBeVisible()

    // Undo removes it
    await page.getByRole('button', { name: 'Undo last change' }).click()
    await expect(page.locator('tbody tr.ant-table-row', { hasText: 'Laptop upgrade' })).toHaveCount(0)

    app.assertNoErrors()
  })
})
