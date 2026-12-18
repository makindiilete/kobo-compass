import { describe, expect, it } from 'vitest'
import { monthlyStatements } from './monthly'
import { sampleState } from './sample'
import { simulate } from './simulate'
import type { Product } from './types'

const TODAY = '2026-12-18'
const products: Product[] = ['mmf', 'fund724', 'piggyvest']

describe('monthlyStatements: exact bank-statement reconciliation', () => {
  it.each(products)('%s: Opening + In − Out + Interest === Closing on EVERY month, and Next Opening === Prev Closing', (product) => {
    const state = sampleState()
    const sim = simulate(state, product, TODAY)
    const months = monthlyStatements(state, sim)
    expect(months.length).toBeGreaterThanOrEqual(13)

    for (let i = 0; i < months.length; i += 1) {
      const m = months[i]
      if (i > 0) {
        expect(m.opening, `${product} ${m.month} opening === prev closing`).toBe(months[i - 1].closing)
      }
      const computed = m.opening + m.totalIn - m.totalOut + m.totalInterest
      expect(Math.abs(computed - m.closing), `${product} ${m.month}: ${m.opening} + ${m.totalIn} - ${m.totalOut} + ${m.totalInterest} vs ${m.closing}`).toBeLessThanOrEqual(200)
      expect(m.exactMatch, `${product} ${m.month} exactMatch`).toBe(true)

      // Sum of per-pot interest matches totalInterest (within rounding of 3 pots)
      const intSum = m.interest.reduce((s, x) => s + x.amount, 0)
      expect(Math.abs(intSum - m.totalInterest), `${product} ${m.month} interest breakdown`).toBeLessThanOrEqual(5)

      // Sum of month-end pots matches Closing (within rounding of 4 buckets)
      const potSum = m.endPots.reduce((s, x) => s + x.amount, 0)
      expect(Math.abs(potSum - m.closing), `${product} ${m.month} pot breakdown`).toBeLessThanOrEqual(5)
    }
  })

  it('Dec/Jan split scenario: cancelling Dec savings splits 13th month savings into ₦700k MMF + ₦300k Fund 724 in ONE clear move, and every month reconciles', () => {
    const s = sampleState()
    const N = (n: number) => n * 100
    s.flows = [
      { id: 'f-nov', kind: 'income', amount: N(500_000), date: '2026-11-27', reason: 'November savings', status: 'done', actual: { date: '2026-11-27', amount: N(500_000) }, lockedIn: { product: 'piggyvest', until: '2027-01-01' } },
      { id: 'f-start', kind: 'income', amount: N(6_000_000), date: '2026-12-01', reason: 'Starting savings', status: 'done', actual: { date: '2026-12-01', time: '10:00', amount: N(6_000_000) } },
      { id: 'f-trip', kind: 'takeOut', amount: N(1_000_000), date: '2026-12-01', reason: 'Holiday trip', status: 'done', actual: { date: '2026-12-01', amount: N(1_000_000) } },
      { id: 'f-ret', kind: 'return', amount: N(1_000_000), date: '2026-12-07', reason: 'Holiday money back', status: 'done', actual: { date: '2026-12-07', time: '16:30', amount: N(1_000_000) } },
      { id: 'f-dec', kind: 'income', amount: N(500_000), date: '2027-01-02', arrivesOn: '2026-12-24', reason: 'December savings', status: 'cancelled' },
      { id: 'f-bonus', kind: 'income', amount: N(1_000_000), date: '2026-12-31', reason: '13th month savings', status: 'planned' },
      { id: 'f-fees', kind: 'bill', amount: N(300_000), date: '2027-01-02', reason: 'School fees', status: 'planned' },
      { id: 'f-jan', kind: 'income', amount: N(500_000), date: '2027-01-31', reason: 'January savings', status: 'planned' },
    ]
    const sim = simulate(s, 'mmf', TODAY)
    const months = monthlyStatements(s, sim)
    const dec = months.find((m) => m.month === '2026-12')!
    const jan = months.find((m) => m.month === '2027-01')!

    // Exact reconciliation in both months
    expect(dec.exactMatch).toBe(true)
    expect(jan.exactMatch).toBe(true)
    expect(jan.opening).toBe(dec.closing)

    // Cancelled Dec savings stays in Dec 2026 budget and is excluded from totalIn
    expect(dec.budget.some((b) => b.flow.id === 'f-dec' && b.flow.status === 'cancelled')).toBe(true)
    expect(dec.totalIn).toBe(N(8_000_000))

    // Thu 31 Dec shows EXACTLY ONE combined split move (never a duplicate standalone divert card!)
    const dec31Todos = dec.moves.filter((mv) => mv.date === '2026-12-31' && mv.status === 'todo')
    expect(dec31Todos).toHaveLength(1)
    const splitMove = dec31Todos[0]
    expect(splitMove.title).toContain('13th month savings')
    expect(splitMove.splits).toEqual([
      { pot: 'mmf', label: 'GT MMF', amount: N(700_000) },
      { pot: 'fund724', label: 'Fund 724', amount: N(300_000) },
    ])
    expect(splitMove.note).toContain('School fees')

    // Mon 4 Jan SafeLock payout sweep explains any extra Fund 724 interest and cites Fri 1 Jan (New Year's Day)
    const jan4Sweep = jan.moves.find((mv) => mv.date === '2027-01-04')!
    expect(jan4Sweep.note).toContain('SafeLock payout')
    expect(jan4Sweep.note).toContain('Fund 724 interest')
    expect(jan4Sweep.note).toContain("New Year's Day")

    // Sun 31 Jan saving investing on Mon 1 Feb shows a hold note on Jan's right panel so it is never missing
    const jan31Hold = jan.moves.find((mv) => mv.date === '2027-01-31')!
    expect(jan31Hold).toBeDefined()
    expect(jan31Hold.title).toContain('Hold January savings for Mon 1 Feb')
    expect(jan31Hold.splits).toEqual([{ pot: 'waiting', label: 'Waiting / in transit', amount: N(500_000) }])
    expect(jan31Hold.note).toContain('Feb 2027')

    // Dividend is marked automatic / internal, not new cash
    const divMove = dec.moves.find((mv) => mv.status === 'auto')!
    expect(divMove.internal).toContain('already in Interest')

    // SafeLock maturity in Jan is marked automatic / internal
    const matMove = jan.moves.find((mv) => mv.status === 'auto')!
    expect(matMove.internal).toContain('already in Opening')
  })

  it('explains the exact arithmetic breakdown when a send combines leftover parked savings, Fund 724 interest, and a SafeLock payout', () => {
    const s = sampleState()
    // Remove Holiday money back so 4 Jan sweep is strictly leftover Dec savings (400k - 250k = 150k) + Fund 724 interest + SafeLock payout
    s.flows = s.flows.filter((f) => f.id !== 's-back')
    const sim = simulate(s, 'mmf', TODAY)
    const jan = monthlyStatements(s, sim).find((m) => m.month === '2027-01')!
    const sweep = jan.moves.find((mv) => mv.date === '2027-01-04')!
    expect(sweep.note).toContain('₦150,000 leftover December savings (₦400,000 − ₦250,000 School fees)')
    expect(sweep.note).toContain('Fund 724 interest')
    expect(sweep.note).toContain('SafeLock payout')
  })

  it('cancelling both Dec savings and 13th month savings flags a shortfall in Jan 2027 cleanly', () => {
    const s = sampleState()
    const N = (n: number) => n * 100
    s.flows = [
      { id: 'f-start', kind: 'income', amount: N(5_000_000), date: '2026-12-01', reason: 'Start', status: 'done', actual: { date: '2026-12-01', time: '10:00', amount: N(5_000_000) } },
      { id: 'f-fees', kind: 'bill', amount: N(300_000), date: '2027-01-02', reason: 'School fees', status: 'planned' },
    ]
    const sim = simulate(s, 'mmf', TODAY)
    const months = monthlyStatements(s, sim)
    const jan = months.find((m) => m.month === '2027-01')!
    expect(jan.hasShortfall).toBe(true)
    expect(jan.moves.some((mv) => mv.status === 'short' && mv.title.includes('School fees'))).toBe(true)
  })

  it('STRESS: cancelling any single flow keeps every month reconciled and Next Opening === Prev Closing on all 3 products', () => {
    const base = sampleState()
    for (const target of base.flows) {
      for (const product of products) {
        const s = structuredClone(base)
        s.flows.find((f) => f.id === target.id)!.status = 'cancelled'
        const sim = simulate(s, product, TODAY)
        const months = monthlyStatements(s, sim)
        const allOk = sim.bills.every((b) => b.ok)
        for (let i = 0; i < months.length; i += 1) {
          const m = months[i]
          if (i > 0) expect(m.opening, `${product} cancel ${target.id} ${m.month}`).toBe(months[i - 1].closing)
          if (allOk) expect(m.exactMatch, `${product} cancel ${target.id} ${m.month} exactMatch`).toBe(true)
        }
      }
    }
  })
})
