import { expect, test } from '@playwright/test'
import { decemberScenarioState, setupApp } from './helpers'
import { newYearsDay } from './record.shared'

test.describe('Phone layout (390×844)', () => {
  test('every page uses bottom tabs, stacked lists instead of wide tables, and has zero horizontal overflow', async ({ page }) => {
    const app = await setupApp(page, { state: decemberScenarioState() })
    await page.goto('#/today')

    const tabs = ['Today', 'Compare', 'Plan', 'Pots', 'Settings'] as const
    for (const tab of tabs) {
      await page.locator('.bottom-tabs').getByRole('link', { name: tab }).click()
      await expect(page.locator('h1')).toBeVisible()

      // No desktop tables cutting off columns on phone (AGENTS.md §5)
      if (tab === 'Plan' || tab === 'Compare' || tab === 'Pots') {
        await expect(page.locator('.ant-table')).toHaveCount(0)
      }

      // No horizontal overflow
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, `Horizontal overflow on ${tab} phone view`).toBeLessThanOrEqual(2)

      const body = await page.locator('main').innerText()
      expect(body).not.toContain('NaN')
    }

    // What-if drawer opens cleanly from phone button
    await page.locator('.phone-only').getByRole('button', { name: 'What if…' }).click()
    await expect(page.getByRole('dialog', { name: /What if/ })).toBeVisible()

    app.assertNoErrors()
  })

  test("New Year's Day: the What happened form works and fits on a phone", async ({ page }) => {
    await newYearsDay(page)
  })
})
