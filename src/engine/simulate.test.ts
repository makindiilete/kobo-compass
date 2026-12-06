import { describe, expect, it } from 'vitest'
import { daysBetween } from './calendar'
import { sampleState } from './sample'
import { effective, simulate } from './simulate'
import type { Product, State } from './types'

const TODAY = '2026-12-06'
const products: Product[] = ['mmf', 'fund724', 'piggyvest']

/** Money in less money out, as the flows say. */
function netFlows(state: State): number {
  return state.flows
    .filter((f) => f.status !== 'cancelled')
    .reduce((n, f) => n + (f.kind === 'income' || f.kind === 'return' ? 1 : -1) * effective(f).amount, 0)
}

describe('every product keeps every kobo', () => {
  it.each(products)('%s: balance at the end = money in − money out + interest', (product) => {
    const state = sampleState()
    const sim = simulate(state, product, TODAY)
    const end = state.settings.end
    expect(Math.abs(sim.balanceOn(end) - (netFlows(state) + sim.interestBy(end)))).toBeLessThan(200)
  })

  it.each(products)('%s: balance never goes below zero', (product) => {
    const sim = simulate(sampleState(), product, TODAY)
    expect(sim.days.every((d) => d.balance >= 0)).toBe(true)
  })
})

describe('MMF', () => {
  const state = sampleState()
  const sim = simulate(state, 'mmf', TODAY)

  it('pays the first dividend at the quarter-end, for 1–31 Dec', () => {
    const div = sim.ledger.find((r) => r.kind === 'dividend')!
    expect(div.date).toBe('2026-12-31')
    expect(div.amount).toBe(Math.round((5_000_000_00 * 0.17 * 31) / 365))
  })

  it('pays the school fees from the parked December savings', () => {
    const fees = sim.bills.find((b) => b.flowId === 's-fees1')!
    expect(fees.fromParked).toBe(250_000_00)
    expect(fees.fromProduct).toBe(0)
  })

  it('parks the savings that arrives on the 24th, and sends the rest on the next working day', () => {
    expect(sim.ledger.find((r) => r.kind === 'park')?.date).toBe('2026-12-24')
    const send = sim.ledger.find((r) => r.kind === 'invest' && r.date > '2026-12-31')!
    expect(send.date).toBe('2027-01-04')
    expect(send.moved).toEqual({ from: '2027-01-02', why: 'Saturday' })
  })

  it('requests a big bill 2 working days early', () => {
    const rent = sim.bills.find((b) => b.flowId === 's-rent')!
    expect(rent.requestOn).toBe('2027-06-28')
    expect(rent.fromIncoming).toBe(400_000_00)
    expect(rent.fromProduct).toBe(2_600_000_00)
  })

  it('moves money blocked by the 30-day rule into Fund 724, rounded up to ₦10,000', () => {
    // ₦1m from 1 Dec, ₦2m on 31 Dec, then a ₦2.5m bill on 20 Jan: the 31 Dec money is
    // still inside its 30 days when the request goes in on 18 Jan.
    const s = sampleState()
    s.flows = [
      { id: 'a', kind: 'income', amount: 1_000_000_00, date: '2026-12-01', reason: 'Start', status: 'planned' },
      { id: 'b', kind: 'income', amount: 2_000_000_00, date: '2026-12-31', reason: 'Bonus', status: 'planned' },
      { id: 'c', kind: 'bill', amount: 2_500_000_00, date: '2027-01-20', reason: 'Bill', status: 'planned' },
    ]
    const r = simulate(s, 'mmf', '2026-11-30')
    const bill = r.bills.find((b) => b.flowId === 'c')!
    expect(bill.ok).toBe(true)
    expect(bill.viaFund724).toBeGreaterThan(0)
    expect(bill.viaFund724 % 10_000_00).toBe(0)
    expect(bill.fromProduct + bill.viaFund724).toBe(2_500_000_00)
    const divert = r.ledger.find((x) => x.kind === 'divert')!
    expect(divert.date).toBe('2026-12-31')
  })
})

describe('PiggyVest', () => {
  it('earns 16% less 10% tax on the interest', () => {
    const state = sampleState()
    state.flows = state.flows.filter((f) => f.id === 's-nov')
    const sim = simulate(state, 'piggyvest', TODAY)
    const days = daysBetween('2026-11-27', '2027-01-01')
    expect(sim.interestBy('2027-01-01')).toBe(Math.round(((400_000_00 * 0.16 * days) / 365) * 0.9))
  })
})

describe('Fund 724', () => {
  it('earns 15% simple interest between plan dates', () => {
    const state = sampleState()
    state.flows = state.flows.filter((f) => f.id === 's-start')
    const sim = simulate(state, 'fund724', TODAY)
    expect(sim.interestBy('2026-12-10')).toBe(Math.round((5_500_000_00 * 0.15 * 10) / 365))
  })
})
