import { monthEnd } from './calendar'
import { NIGERIAN_HOLIDAYS } from './holidays'
import type { Flow, State } from './types'

/**
 * A made-up plan used by the tests and shown before you connect your Gist.
 * Round, fictional figures only: real figures live in your private Gist.
 */
export function sampleState(): State {
  const N = (naira: number) => naira * 100
  const flows: Flow[] = [
    { id: 's-nov', kind: 'income', amount: N(400_000), date: '2026-11-27', reason: 'November savings', status: 'done', actual: { date: '2026-11-27', amount: N(400_000) }, lockedIn: { product: 'piggyvest', until: '2027-01-01' }, seriesId: 'savings' },
    { id: 's-start', kind: 'income', amount: N(5_500_000), date: '2026-12-01', reason: 'Starting savings', status: 'done', actual: { date: '2026-12-01', amount: N(5_500_000) } },
    { id: 's-out', kind: 'takeOut', amount: N(500_000), date: '2026-12-01', reason: 'Holiday trip', status: 'done', actual: { date: '2026-12-01', amount: N(500_000) } },
    { id: 's-back', kind: 'return', amount: N(500_000), date: '2027-01-02', reason: 'Holiday money back', status: 'planned', linksTo: 's-out' },
    { id: 's-dec', kind: 'income', amount: N(400_000), date: '2027-01-02', arrivesOn: '2026-12-24', reason: 'December savings', status: 'planned', seriesId: 'savings' },
    { id: 's-fees1', kind: 'bill', amount: N(250_000), date: '2027-01-02', reason: 'School fees', status: 'planned', seriesId: 'fees' },
  ]
  for (let m = 1; m <= 12; m += 1) {
    flows.push({ id: `s-sal-${m}`, kind: 'income', amount: N(400_000), date: monthEnd(2027, m), reason: 'Monthly savings', status: 'planned', seriesId: 'savings' })
  }
  flows.push(
    { id: 's-rent', kind: 'bill', amount: N(3_000_000), date: '2027-06-30', reason: 'Rent', status: 'planned' },
    { id: 's-car', kind: 'bill', amount: N(6_000_000), date: '2027-10-31', reason: 'Car', status: 'planned' },
  )
  return {
    version: 1,
    settings: {
      plan: 'mmf',
      start: '2026-12-01',
      end: '2027-12-31',
      horizon: '2027-12-31',
      cutoff: '14:00',
      mmfMinHoldDays: 30,
      requestLeadDays: 2,
      overflowRoundTo: N(10_000),
      piggyvestTaxPercent: 10,
      fund724InstantLimit: N(1_000_000),
    },
    flows,
    rates: [
      { id: 'r-mmf', product: 'mmf', from: '2026-11-01', rate: 17, source: 'quoted' },
      { id: 'r-724', product: 'fund724', from: '2026-11-01', rate: 15, source: 'quoted' },
      { id: 'r-pv', product: 'piggyvest', from: '2026-11-01', rate: 16, source: 'quoted' },
    ],
    holidays: NIGERIAN_HOLIDAYS,
    pots: [
      { id: 'p-mmf', name: 'GT MMF · Quarterly', product: 'mmf', inPlan: true },
      { id: 'p-pv', name: 'PiggyVest SafeLock', product: 'piggyvest', inPlan: true },
    ],
    txns: [
      { id: 't-mmf', potId: 'p-mmf', type: 'deposit', date: '2026-12-01', time: '10:00', amount: N(5_000_000), settles: 's-start' },
      { id: 't-pv', potId: 'p-pv', type: 'deposit', date: '2026-11-27', amount: N(400_000), lockUntil: '2027-01-01', settles: 's-nov' },
    ],
    changes: [],
  }
}
