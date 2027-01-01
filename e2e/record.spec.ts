import { test } from '@playwright/test'
import { newYearsDay } from './record.shared'

test("New Year's Day: split pay, a matured SafeLock logged by mistake, and money on its way", async ({ page }) => {
  await newYearsDay(page)
})
