import { expect, type Locator, type Page } from '@playwright/test'
import { sampleState } from '../src/engine/sample'
import type { State } from '../src/engine/types'

export const DEFAULT_NOW = '2026-12-18T10:00:00Z'

/**
 * Installs a frozen clock and fails the test if any console.error or uncaught pageerror occurs.
 * Optionally seeds localStorage with a custom state before navigation.
 */
export async function setupApp(page: Page, opts: { now?: string; state?: State } = {}) {
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`)
  })
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`)
  })

  await page.clock.install({ time: new Date(opts.now ?? DEFAULT_NOW) })

  if (opts.state) {
    const json = JSON.stringify(opts.state)
    await page.addInitScript((payload: string) => {
      localStorage.setItem('kobo-compass/state', payload)
    }, json)
  }

  return {
    assertNoErrors() {
      expect(errors, `Unexpected browser errors:\n${errors.join('\n')}`).toEqual([])
    },
  }
}

/** Opens an antd Select and picks the option containing `text`. */
export async function choose(page: Page, select: Locator, text: string) {
  await select.click()
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option', { hasText: text }).first().click()
}

/** A fictional state matching the multi-step Dec/Jan scenario (early return after 2pm, parked Dec savings, 31 Dec bonus, 2 Jan bill). */
export function decemberScenarioState(): State {
  const s = sampleState()
  const N = (n: number) => n * 100
  s.flows = [
    { id: 'f-nov', kind: 'income', amount: N(500_000), date: '2026-11-27', reason: 'November savings', status: 'done', actual: { date: '2026-11-27', amount: N(500_000) }, lockedIn: { product: 'piggyvest', until: '2027-01-01' }, seriesId: 'savings' },
    { id: 'f-start', kind: 'income', amount: N(6_000_000), date: '2026-12-01', reason: 'Starting savings', status: 'done', actual: { date: '2026-12-01', time: '10:00', amount: N(6_000_000) } },
    { id: 'f-out', kind: 'takeOut', amount: N(1_000_000), date: '2026-12-01', reason: 'Holiday trip', status: 'done', actual: { date: '2026-12-01', amount: N(1_000_000) } },
    { id: 'f-ret', kind: 'return', amount: N(1_000_000), date: '2026-12-07', reason: 'Holiday money back', status: 'done', actual: { date: '2026-12-07', time: '16:30', amount: N(1_000_000) }, linksTo: 'f-out' },
    { id: 'f-dec', kind: 'income', amount: N(500_000), date: '2027-01-02', arrivesOn: '2026-12-24', reason: 'December savings', status: 'planned', seriesId: 'savings' },
    { id: 'f-bonus', kind: 'income', amount: N(1_000_000), date: '2026-12-31', reason: '13th month savings', status: 'planned' },
    { id: 'f-fees', kind: 'bill', amount: N(300_000), date: '2027-01-02', reason: 'School fees', status: 'planned' },
    { id: 'f-jan', kind: 'income', amount: N(500_000), date: '2027-01-31', reason: 'January savings', status: 'planned', seriesId: 'savings' },
    { id: 'f-rent', kind: 'bill', amount: N(3_000_000), date: '2027-06-30', reason: 'Rent', status: 'planned' },
  ]
  s.txns = [
    { id: 't-mmf', potId: 'p-mmf', type: 'deposit', date: '2026-12-01', time: '10:00', amount: N(5_000_000), settles: 'f-start' },
    { id: 't-ret', potId: 'p-mmf', type: 'deposit', date: '2026-12-07', time: '16:30', amount: N(1_000_000), settles: 'f-ret' },
    { id: 't-pv', potId: 'p-pv', type: 'deposit', date: '2026-11-27', amount: N(500_000), lockUntil: '2027-01-01', settles: 'f-nov' },
  ]
  return s
}

/** Parse a table Date cell like "Thu 24 Dec 2026" into a sortable timestamp. */
export function parseShortDateWithYear(text: string): number {
  const m = text.match(/(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{4})/)
  if (!m) throw new Error(`Could not parse date from "${text}"`)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return Date.UTC(Number(m[3]), months.indexOf(m[2]), Number(m[1]))
}
