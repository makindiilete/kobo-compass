import { expect, type Page } from '@playwright/test'
import { choose, decemberScenarioState, setupApp } from './helpers'

/**
 * New Year's Day, with fictional figures: a bonus split between the MMF and Fund 724 (for a bill),
 * then a matured SafeLock logged as if it were new pay. Runs on a laptop and on a phone.
 */
export async function newYearsDay(page: Page) {
  const state = decemberScenarioState()
  state.pots.push({ id: 'p-724', name: 'Fund 724 · Parking', product: 'fund724', inPlan: true })
  const app = await setupApp(page, { state, now: '2027-01-01T10:00:00Z' })
  await page.goto('#/today')
  const form = page.getByRole('dialog', { name: 'What happened?' })
  const total = form.getByTestId('before-after')

  // 1. I got paid ₦1,200,000: ₦900,000 to the MMF, ₦300,000 kept for the school fees.
  await page.getByRole('button', { name: 'Log what happened' }).click()
  await form.getByText('I got paid').click()
  await choose(page, form.locator('.ant-form-item', { hasText: 'Which pay?' }).locator('.ant-select'), '13th month savings')
  await form.getByRole('spinbutton', { name: 'How much came in, in total?' }).fill('1200000')
  await form.getByRole('button', { name: 'Some of it went somewhere else' }).click()
  await choose(page, form.locator('.ant-select').filter({ has: page.getByLabel('Pot 2') }), 'Fund 724 · Parking')
  await form.getByLabel('Amount 2').fill('300000')
  await choose(page, form.locator('.ant-select').filter({ has: page.getByLabel('Bill 2') }), 'School fees')
  await expect(total).toContainText('₦900,000 shows as on its way to the MMF')
  await expect(total).toContainText('₦300,000 waits in Fund 724 for School fees')
  const overflow = await form.evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(overflow, 'the form fits the screen').toBeLessThanOrEqual(1)
  await form.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(form).toBeHidden()

  // The headline leaves out money that has not landed, and says so.
  const onItsWay = page.getByTestId('on-its-way')
  await expect(onItsWay).toContainText('₦900,000 on its way · earns from Mon 4 Jan')

  // 2. The matured SafeLock, logged by mistake as new pay: the app asks first.
  await page.getByRole('button', { name: 'Log what happened' }).click()
  await form.getByText('I got paid').click()
  await choose(page, form.locator('.ant-form-item', { hasText: 'Which pay?' }).locator('.ant-select'), 'Something else')
  await form.getByLabel('What was it?').fill('Top up')
  await form.getByRole('spinbutton', { name: 'How much came in, in total?' }).fill('507000')
  await expect(form).toContainText('has not been moved yet')
  await expect(form.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  await form.getByRole('button', { name: 'Yes, I moved it' }).click()
  await expect(form.getByRole('radio', { name: /I moved my own money/ })).toBeChecked()
  await expect(total).toContainText('Your total stays the same')
  await form.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(form).toBeHidden()

  // 3. Both are on their way; "It's showing now" lands one of them.
  await expect(onItsWay.getByRole('button', { name: "It's showing now" })).toHaveCount(2)
  await onItsWay.getByRole('button', { name: "It's showing now" }).first().click()
  await expect(onItsWay.getByRole('button', { name: "It's showing now" })).toHaveCount(1)

  // 4. Paying the fees: the pot where the money waits is chosen already, and the total goes down.
  await page.getByRole('button', { name: 'Log what happened' }).click()
  await form.getByText('I paid a bill').click()
  await choose(page, form.locator('.ant-form-item', { hasText: 'Which bill?' }).locator('.ant-select'), 'School fees')
  await expect(form.locator('.ant-form-item', { hasText: 'Paid from' })).toContainText('Fund 724 · Parking')
  await expect(total).toContainText('School fees is marked done')
  await form.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(form).toBeHidden()

  // 5. Changing one side of a move changes the other.
  await page.getByRole('link', { name: 'Pots' }).filter({ visible: true }).click()
  await page.getByRole('button', { name: 'Edit', exact: true }).nth(await moveIndex(page)).click()
  const edit = page.getByRole('dialog', { name: 'Edit transaction' })
  await expect(edit).toContainText('change on both sides')
  await edit.getByRole('spinbutton', { name: 'Amount' }).fill('506500')
  await edit.getByRole('button', { name: 'Save and recalculate' }).click()
  await expect(edit).toBeHidden()
  await expect(page.getByText('₦506,500', { exact: true }).filter({ visible: true })).toHaveCount(2)
  app.assertNoErrors()
}

/** Which Edit button belongs to a "Moved in" row (a table row on a laptop, a stacked one on a phone). */
async function moveIndex(page: Page): Promise<number> {
  await expect(page.getByText('Moved in', { exact: true })).toBeVisible()
  return page.evaluate(() => {
    const tag = [...document.querySelectorAll('main .ant-tag')].find((t) => t.textContent === 'Moved in')!
    const before = [...document.querySelectorAll('main button[aria-label="Edit"]')]
    return before.findIndex((b) => Boolean(tag.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING))
  })
}
