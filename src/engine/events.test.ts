import { describe, expect, it } from 'vitest'
import { groupLedger } from './events'
import { sampleState } from './sample'
import { simulate } from './simulate'
import type { Product } from './types'

const TODAY = '2026-12-06'
const products: Product[] = ['mmf', 'fund724', 'piggyvest']

const events = (product: Product) => groupLedger(simulate(sampleState(), product, TODAY).ledger)

describe('a send that also carries a SafeLock payout', () => {
  // Only December savings is left on 2 Jan, so the 4 Jan send holds it plus the 1 Jan SafeLock payout.
  const state = sampleState()
  state.flows = state.flows.filter((f) => f.id !== 's-back' && f.id !== 's-fees1')
  const ledger = simulate(state, 'mmf', TODAY).ledger
  const evs = groupLedger(ledger)

  it('is its own row, not a step under the saving', () => {
    const dec = evs.find((e) => e.flowId === 's-dec')!
    expect(dec.kinds).not.toContain('invest')
    expect(dec.steps.every((st) => !st.text.startsWith('Send to'))).toBe(true)
    const send = evs.find((e) => e.kinds.includes('invest') && e.date === '2027-01-04')!
    expect(send.amount).toBeGreaterThan(400_000_00 + 405_000_00)
  })

  it('says the payout is in it', () => {
    const send = evs.find((e) => e.kinds.includes('invest') && e.date === '2027-01-04')!
    expect(send.note).toBe('December savings + SafeLock payout')
  })

  it('the payout does not add to your savings: the balance moves by about a day of interest', () => {
    const sim = simulate(state, 'mmf', TODAY)
    const before = sim.balanceOn('2026-12-31')
    const after = sim.balanceOn('2027-01-01')
    expect(after - before).toBeLessThan(5_000_00)
  })
})

describe('groupLedger: one row per event', () => {
  it.each(products)('%s: every ledger row lands in exactly one event', (product) => {
    const ledger = simulate(sampleState(), product, TODAY).ledger
    const ids = groupLedger(ledger).flatMap((e) => e.rowIds)
    expect(ids.slice().sort()).toEqual(ledger.map((r) => r.id).sort())
  })

  it.each(products)('%s: events stay in date order', (product) => {
    const dates = events(product).map((e) => e.date)
    expect(dates).toEqual(dates.slice().sort())
  })

  it('MMF: a saving parked in Fund 724 and its plan-date row become one event', () => {
    const dec = events('mmf').filter((e) => e.flowId === 's-dec')
    expect(dec).toHaveLength(1)
    const e = dec[0]
    expect(e.label).toBe('December savings')
    expect(e.date).toBe('2026-12-24')
    expect(e.endDate).toBe('2027-01-02')
    expect(e.amount).toBe(400_000_00)
    expect(e.place).toBe('fund724')
    expect(e.action).toBe(true)
    expect(e.kinds).toEqual(expect.arrayContaining(['park', 'income']))
    expect(e.steps.map((s) => s.date)).toEqual(['2026-12-24', '2027-01-02'])
  })

  it('MMF: a send that covers several savings stays its own row', () => {
    const batch = events('mmf').find((e) => e.kinds.includes('invest') && e.date === '2027-01-04')!
    expect(batch.flowId).toBe('s-back')
    expect(batch.steps).toEqual([])
    expect(batch.label).toBe('Send to the MMF')
    expect(events('mmf').find((e) => e.flowId === 's-back' && e.kinds.includes('return'))).toBeDefined()
  })

  it('MMF: a saving sent on its own folds its "Send to the MMF" step in', () => {
    const e = events('mmf').find((x) => x.flowId === 's-sal-1')!
    expect(e.kinds).toEqual(expect.arrayContaining(['income', 'invest']))
    expect(e.date).toBe('2027-01-31')
    expect(e.endDate).toBe('2027-02-01')
    expect(e.action).toBe(true)
    expect(e.amount).toBe(400_000_00)
    // "Money arrives" is the row's own date, so only the send is listed under it.
    expect(e.steps.map((st) => st.date)).toEqual(['2027-02-01'])
  })

  it('MMF: a big bill and its request from the MMF become one event on the request day', () => {
    const e = events('mmf').find((x) => x.flowId === 's-rent')!
    expect(e.kinds).toEqual(expect.arrayContaining(['bill', 'request']))
    expect(e.date).toBe('2027-06-28')
    expect(e.endDate).toBe('2027-06-30')
    expect(e.amount).toBe(-3_000_000_00)
    expect(e.action).toBe(true)
    // The request is only the part the MMF has to give, so it names its own amount.
    expect(e.steps[0].text).toContain('₦2,600,000')
  })

  it('PiggyVest: a re-lock of the whole pot names its own amount under a monthly saving', () => {
    const e = events('piggyvest').find((x) => x.flowId === 's-sal-1')!
    expect(e.amount).toBe(400_000_00)
    expect(e.steps[0].text).toMatch(/Lock in a new SafeLock until .* · ₦6,\d{3},\d{3}$/)
  })

  it('Fund 724: a saving that lands early and is counted on its plan date is one event', () => {
    expect(events('fund724').filter((e) => e.flowId === 's-dec')).toHaveLength(1)
  })

  it('a single-row event keeps its own note and has no steps', () => {
    const fees = events('mmf').find((e) => e.flowId === 's-fees1')!
    expect(fees.steps).toEqual([])
    expect(fees.note).toContain('Fund 724')
  })

  it('an event is done only when every step is done, and shows a balance from its last step', () => {
    const sim = simulate(sampleState(), 'mmf', TODAY)
    const start = groupLedger(sim.ledger).find((e) => e.flowId === 's-start')!
    expect(start.status).toBe('done')
    expect(start.action).toBe(false)
    const dec = groupLedger(sim.ledger).find((e) => e.flowId === 's-dec')!
    expect(dec.status).toBe('planned')
    const last = sim.ledger.find((r) => r.id === dec.rowIds[dec.rowIds.length - 1])!
    expect(dec.balance).toBe(last.balance)
  })

  it('dividends and payouts have no flow, so they stay one row each', () => {
    const div = events('mmf').find((e) => e.kinds.includes('dividend'))!
    expect(div.flowId).toBeUndefined()
    expect(div.steps).toEqual([])
    expect(div.action).toBe(false)
  })
})
