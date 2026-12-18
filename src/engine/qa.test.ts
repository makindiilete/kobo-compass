import { describe, expect, it } from 'vitest'
import { monthEnds } from './calendar'
import { derive } from './derive'
import { describeMove } from './describe'
import { groupLedger } from './events'
import { valuePot } from './pots'
import { sampleState } from './sample'
import { effective, simulate } from './simulate'
import type { Product, State } from './types'

const products: Product[] = ['mmf', 'fund724', 'piggyvest']

function netFlows(state: State): number {
  return state.flows
    .filter((f) => f.status !== 'cancelled')
    .reduce((n, f) => n + (f.kind === 'income' || f.kind === 'return' ? 1 : -1) * effective(f).amount, 0)
}

describe('QA Bug Reproductions', () => {
  it('BUG 1: grouped event balance matches the row date and stays chronological when another event happens mid-span', () => {
    // Reproduces the user's exact scenario:
    // 1 Dec start (done), 7 Dec return after 2pm (done), 31 Dec bonus (+1M), 2 Jan bill (-300k), Dec savings cancelled.
    const s = sampleState()
    s.flows = [
      { id: 'f-start', kind: 'income', amount: 5_000_000_00, date: '2026-12-01', reason: 'Start', status: 'done', actual: { date: '2026-12-01', time: '10:00', amount: 5_000_000_00 } },
      { id: 'f-ret', kind: 'return', amount: 1_000_000_00, date: '2026-12-07', reason: 'Money back', status: 'done', actual: { date: '2026-12-07', time: '16:00', amount: 1_000_000_00 } },
      { id: 'f-bonus', kind: 'income', amount: 1_000_000_00, date: '2026-12-31', reason: '13th month', status: 'planned' },
      { id: 'f-fees', kind: 'bill', amount: 300_000_00, date: '2027-01-02', reason: 'School fees', status: 'planned' },
    ]
    const sim = simulate(s, 'mmf', '2026-12-18')
    const evs = groupLedger(sim.ledger)
    // Every event's displayed balance must match the actual balance on the date the row sits on,
    // and the bill due on 2 Jan must sit on 2 Jan (not yanked back to 8 Dec ahead of 31 Dec).
    const fees = evs.find((e) => e.flowId === 'f-fees')!
    expect(fees.date).toBe('2027-01-02')
    for (const e of evs) {
      expect(e.balance).toBe(sim.balanceOn(e.date))
    }
  })

  it('BUG 2: engine must never retroactively divert from a DONE / past deposit', () => {
    const s = sampleState()
    s.flows = [
      { id: 'f-start', kind: 'income', amount: 5_000_000_00, date: '2026-12-01', reason: 'Start', status: 'done', actual: { date: '2026-12-01', time: '10:00', amount: 5_000_000_00 } },
      { id: 'f-ret', kind: 'return', amount: 1_000_000_00, date: '2026-12-07', reason: 'Money back', status: 'done', actual: { date: '2026-12-07', time: '16:00', amount: 1_000_000_00 } },
      { id: 'f-fees', kind: 'bill', amount: 300_000_00, date: '2027-01-02', reason: 'School fees', status: 'planned' },
    ]
    const sim = simulate(s, 'mmf', '2026-12-18')
    // 2026-12-08 is in the past and f-ret is already DONE. Engine must NOT invent a diversion on 2026-12-08.
    const pastDiverts = sim.ledger.filter((r) => r.kind === 'divert' && r.date < '2026-12-18')
    expect(pastDiverts).toEqual([])
    const retSend = sim.ledger.find((r) => r.kind === 'invest' && r.flowId === 'f-ret')!
    expect(retSend.amount).toBe(1_000_000_00)
    // Because no future deposit can be diverted in time and MMF tranches are inside 30 days, bill should be flagged not ok.
    expect(sim.bills.find((b) => b.flowId === 'f-fees')!.ok).toBe(false)
  })

  it('BUG 3: diversion larger than the deposit being diverted must NEVER create money out of thin air', () => {
    // 1 Dec: 1M, 31 Dec: 500k, 20 Jan: 2M bill.
    // On 18 Jan, 1 Dec (1M) is free, 500k (31 Dec) is locked -> missing 1M -> rounded 1M > 500k deposit!
    const s = sampleState()
    s.flows = [
      { id: 'a', kind: 'income', amount: 1_000_000_00, date: '2026-12-01', reason: 'Start', status: 'planned' },
      { id: 'b', kind: 'income', amount: 500_000_00, date: '2026-12-31', reason: 'Small deposit', status: 'planned' },
      { id: 'c', kind: 'bill', amount: 1_400_000_00, date: '2027-01-20', reason: 'Big bill', status: 'planned' },
    ]
    // Even bigger: 1 Dec 1M, 15 Dec 400k, 31 Dec 300k, 20 Jan 1.6M bill -> needs 600k diverted, 31 Dec only has 300k!
    s.flows = [
      { id: 'a', kind: 'income', amount: 1_000_000_00, date: '2026-12-01', reason: 'Start', status: 'planned' },
      { id: 'b1', kind: 'income', amount: 400_000_00, date: '2026-12-22', reason: 'Mid deposit', status: 'planned' },
      { id: 'b2', kind: 'income', amount: 300_000_00, date: '2026-12-31', reason: 'Small deposit', status: 'planned' },
      { id: 'c', kind: 'bill', amount: 1_600_000_00, date: '2027-01-20', reason: 'Big bill', status: 'planned' },
    ]
    const sim = simulate(s, 'mmf', '2026-11-30')
    const end = s.settings.end
    // Accounting invariant MUST hold: balance = in - out + interest!
    expect(Math.abs(sim.balanceOn(end) - (netFlows(s) + sim.interestBy(end)))).toBeLessThan(200)
  })

  it('BUG 4: weekday deposit logged after 2:00pm says "after 2:00pm", NOT "non-working day"', () => {
    const s = sampleState()
    s.flows = [
      { id: 'f-ret', kind: 'return', amount: 1_000_000_00, date: '2026-12-07', reason: 'Money back', status: 'done', actual: { date: '2026-12-07', time: '16:00', amount: 1_000_000_00 } },
    ]
    const sim = simulate(s, 'mmf', '2026-12-18')
    const send = sim.ledger.find((r) => r.kind === 'invest')!
    expect(send.date).toBe('2026-12-08')
    expect(send.moved?.why).not.toBe('non-working day')
    expect(send.moved?.why).toContain('2:00pm')
  })

  it('BUG 5: grouped event must NOT say "moved from Mon 7 Dec" when its own displayed date IS Mon 7 Dec', () => {
    const s = sampleState()
    s.flows = [
      { id: 'f-ret', kind: 'return', amount: 1_000_000_00, date: '2026-12-07', reason: 'Money back', status: 'done', actual: { date: '2026-12-07', time: '16:00', amount: 1_000_000_00 } },
    ]
    const evs = groupLedger(simulate(s, 'mmf', '2026-12-18').ledger)
    const e = evs.find((x) => x.flowId === 'f-ret')!
    if (e.moved) {
      expect(e.moved.from).not.toBe(e.date)
    }
  })

  it('BUG 6: billView on Fund 724 and PiggyVest must NOT claim a ₦3M rent bill is "Paid from the money coming in that day"', () => {
    const s724 = sampleState()
    s724.settings.plan = 'fund724'
    const d724 = derive(s724, new Date('2026-12-06T10:00:00Z'))
    const rent724 = d724.bills.find((b) => b.flowId === 's-rent')!
    expect(rent724.fromProduct).toBe(2_600_000_00)
    expect(rent724.note).not.toBe('Paid from the money coming in that day')
    expect(rent724.note).toContain('Fund 724')

    const sPv = sampleState()
    sPv.settings.plan = 'piggyvest'
    const dPv = derive(sPv, new Date('2026-12-06T10:00:00Z'))
    const rentPv = dPv.bills.find((b) => b.flowId === 's-rent')!
    expect(rentPv.fromProduct).toBe(2_600_000_00)
    expect(rentPv.note).not.toBe('Paid from the money coming in that day')
    expect(rentPv.note).toContain('PiggyVest')
  })

  it('BUG 7: two MMF statements in a row must compare cumulative expected vs cumulative actual', () => {
    const s = sampleState()
    // 4 days at 17%
    const st1 = Math.round((5_000_000_00 * 0.17 * 4) / 365)
    // 10 days at 17%
    const st2 = Math.round((5_000_000_00 * 0.17 * 10) / 365)
    s.txns.push(
      { id: 'st1', potId: 'p-mmf', type: 'statement', date: '2026-12-05', amount: st1, postedTo: '2026-12-04' },
      { id: 'st2', potId: 'p-mmf', type: 'statement', date: '2026-12-11', amount: st2, postedTo: '2026-12-10' },
    )
    const v = valuePot(s, s.pots[0], '2026-12-11')
    expect(v.statements).toHaveLength(2)
    // Actual matches 17% exactly, so expected must be within a few kobo of actual!
    expect(Math.abs(v.statements[1].actual - v.statements[1].expected)).toBeLessThan(100)
    expect(v.statements[1].impliedRate).toBeCloseTo(17, 1)
  })

  it('BUG 8: after Q1 dividend reinvestment, MMF pot units + interest must equal pot value', () => {
    const s = sampleState()
    const v = valuePot(s, s.pots[0], '2027-01-10')
    // On 2026-12-31, Dec interest was reinvested into units.
    // v.units (shown as "Units at ₦1.00") + v.interest must reconcile with v.value!
    const holdingsSum = v.holdings.reduce((n, h) => n + h.amount, 0)
    expect(Math.abs(holdingsSum - v.units)).toBeLessThan(5)
    expect(Math.abs(v.units + v.interest - v.value)).toBeLessThan(5)
    expect(v.units).toBeGreaterThan(v.principal)
  })

  it('BUG 9: describeMove for park must not say "The other ₦0" or negative when a bill uses all parked money', () => {
    const s = sampleState()
    // Make school fees equal to December savings (400k)
    s.flows.find((f) => f.id === 's-fees1')!.amount = 400_000_00
    const d = derive(s, new Date('2026-12-06T10:00:00Z'))
    const m = describeMove(d.nextMove!, s, d.sim.bills)
    expect(m.detail).not.toContain('₦0')
    expect(m.detail).not.toContain('−₦')
  })

  it('BUG 10: monthEnds(from, to) when from > to must return [] instead of hanging forever', () => {
    expect(monthEnds('2027-06-01', '2026-12-01')).toEqual([])
  })

  it('BUG 15: diverts from a future deposit arriving between req (29 Dec) and haveBy (31 Dec) instead of failing or pushing a ₦0 request', () => {
    const s = sampleState()
    s.flows = [
      { id: 'f-start', kind: 'income', amount: 5_000_000_00, date: '2026-12-01', reason: 'Start', status: 'done', actual: { date: '2026-12-01', time: '10:00', amount: 5_000_000_00 } },
      { id: 'f-ret', kind: 'return', amount: 1_000_000_00, date: '2026-12-07', reason: 'Money back', status: 'done', actual: { date: '2026-12-07', time: '16:30', amount: 1_000_000_00 } },
      { id: 'f-bonus', kind: 'income', amount: 1_000_000_00, date: '2026-12-31', reason: '13th month', status: 'planned' },
      { id: 'f-fees', kind: 'bill', amount: 300_000_00, date: '2027-01-02', reason: 'School fees', status: 'planned' },
    ]
    const sim = simulate(s, 'mmf', '2026-12-18')
    const fees = sim.bills.find((b) => b.flowId === 'f-fees')!
    expect(fees.ok).toBe(true)
    expect(fees.viaFund724).toBe(300_000_00)
    // Diverts from 31 Dec (future), never from 8 Dec (done/past)
    const diverts = sim.ledger.filter((r) => r.kind === 'divert')
    expect(diverts).toHaveLength(1)
    expect(diverts[0].date).toBe('2026-12-31')
    expect(diverts[0].amount).toBe(300_000_00)
    // No bogus ₦0 request row
    expect(sim.ledger.filter((r) => r.kind === 'request' && r.amount === 0)).toEqual([])
    // Balance drops on 2 Jan (after 31 Dec), and accounting holds to the kobo
    expect(sim.balanceOn('2027-01-02')).toBeLessThan(sim.balanceOn('2026-12-31'))
    const end = s.settings.end
    expect(Math.abs(sim.balanceOn(end) - (netFlows(s) + sim.interestBy(end)))).toBeLessThan(200)
  })

  it('STRESS: cancelling any single flow preserves accounting invariant and chronological event balances on all 3 products', () => {
    const base = sampleState()
    for (const target of base.flows) {
      for (const product of products) {
        const s = structuredClone(base)
        const f = s.flows.find((x) => x.id === target.id)!
        f.status = 'cancelled'
        const sim = simulate(s, product, '2026-12-06')
        const end = s.settings.end
        expect(sim.days.every((d) => d.balance >= 0), `non-negative balance cancel ${target.id} on ${product}`).toBe(true)
        if (sim.bills.every((b) => b.ok)) {
          const diff = Math.abs(sim.balanceOn(end) - (netFlows(s) + sim.interestBy(end)))
          expect(diff, `cancel ${target.id} on ${product}`).toBeLessThan(300)
        }
        const evs = groupLedger(sim.ledger)
        // Strict date ordering, exact balance alignment, and never "moved from X" on date X
        for (let i = 0; i < evs.length; i += 1) {
          const e = evs[i]
          if (i > 0) expect(e.date >= evs[i - 1].date, `date order ${e.date} >= ${evs[i - 1].date}`).toBe(true)
          expect(e.balance, `event ${e.label} (${e.date}) on ${product} after cancel ${target.id}`).toBe(sim.balanceOn(e.date))
          if (e.moved) expect(e.moved.from, `moved.from !== date on ${e.label}`).not.toBe(e.date)
        }
        // Every ledger row appears in exactly one event
        const ids = evs.flatMap((e) => e.rowIds).sort()
        expect(ids).toEqual(sim.ledger.map((r) => r.id).sort())
      }
    }
  })

  it('STRESS: empty plan (all flows cancelled) never crashes derive or groupLedger', () => {
    const s = sampleState()
    for (const f of s.flows) f.status = 'cancelled'
    for (const product of products) {
      s.settings.plan = product
      const d = derive(s, new Date('2026-12-18T10:00:00Z'))
      expect(groupLedger(d.sim.ledger)).toEqual([])
      expect(d.bills).toEqual([])
      expect(d.sim.balanceOn(s.settings.end)).toBe(0)
    }
  })

  it('STRESS: multi-deposit diversion across two future deposits stays balanced to the kobo', () => {
    const s = sampleState()
    s.flows = [
      { id: 'a', kind: 'income', amount: 1_000_000_00, date: '2026-12-01', reason: 'Start', status: 'planned' },
      { id: 'b1', kind: 'income', amount: 400_000_00, date: '2026-12-22', reason: 'Mid', status: 'planned' },
      { id: 'b2', kind: 'income', amount: 300_000_00, date: '2026-12-31', reason: 'End', status: 'planned' },
      { id: 'c', kind: 'bill', amount: 1_600_000_00, date: '2027-01-20', reason: 'Big bill', status: 'planned' },
    ]
    const sim = simulate(s, 'mmf', '2026-11-30')
    const bill = sim.bills.find((b) => b.flowId === 'c')!
    expect(bill.ok).toBe(true)
    expect(bill.viaFund724).toBe(600_000_00)
    expect(bill.fromProduct).toBe(1_000_000_00)
    const end = s.settings.end
    expect(Math.abs(sim.balanceOn(end) - (netFlows(s) + sim.interestBy(end)))).toBeLessThan(200)
    const evs = groupLedger(sim.ledger)
    for (const e of evs) expect(e.balance).toBe(sim.balanceOn(e.date))
  })

  it('STRESS: two bills competing for the same future deposit never invent money', () => {
    const s = sampleState()
    s.flows = [
      { id: 'a', kind: 'income', amount: 1_000_000_00, date: '2026-12-01', reason: 'Start', status: 'planned' },
      { id: 'b', kind: 'income', amount: 500_000_00, date: '2026-12-31', reason: 'Deposit', status: 'planned' },
      { id: 'c1', kind: 'bill', amount: 700_000_00, date: '2027-01-15', reason: 'Bill 1', status: 'planned' },
      { id: 'c2', kind: 'bill', amount: 700_000_00, date: '2027-01-20', reason: 'Bill 2', status: 'planned' },
    ]
    const sim = simulate(s, 'mmf', '2026-11-30')
    expect(sim.days.every((d) => d.balance >= 0)).toBe(true)
    if (sim.bills.every((b) => b.ok)) {
      const end = s.settings.end
      expect(Math.abs(sim.balanceOn(end) - (netFlows(s) + sim.interestBy(end)))).toBeLessThan(200)
    }
  })

  it('STRESS: all rates removed or replaced never produces NaN', () => {
    const s = sampleState()
    s.rates = s.rates.map((r) => ({ ...r, replaced: true }))
    const d = derive(s, new Date('2026-12-18T10:00:00Z'))
    for (const p of products) {
      expect(Number.isNaN(d.year.interest[p])).toBe(false)
      expect(d.year.interest[p]).toBe(0)
    }
    expect(Number.isNaN(d.total.value)).toBe(false)
  })
})
