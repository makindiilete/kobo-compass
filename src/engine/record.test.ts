import { describe, expect, it } from 'vitest'
import { derive } from './derive'
import { matchBalance, preview, record, startFrom, type Entry, type MovedEntry, type PaidEntry } from './record'
import { sampleState } from './sample'
import { effective, simulate } from './simulate'
import type { Product, State } from './types'

const N = (n: number) => n * 100
const at = (iso: string) => new Date(iso) // Lagos is UTC+1
const NEW_YEAR = at('2027-01-01T09:00:00Z')

/** The sample plan plus a bonus due 31 Dec, school fees on 11 Jan, and a Fund 724 pot outside the plan. */
function withBonus(): State {
  const s = sampleState()
  s.flows = s.flows.filter((f) => f.id !== 's-back' && f.id !== 's-dec')
  s.flows.find((f) => f.id === 's-fees1')!.date = '2027-01-11'
  s.flows.push({ id: 's-bonus', kind: 'income', amount: N(700_000), date: '2026-12-31', reason: 'Bonus', status: 'planned' })
  s.pots.push({ id: 'p-724', name: 'GT Fund 724', product: 'fund724', inPlan: false })
  return s
}

let seq = 0
const id = (prefix: string) => `${prefix}-test-${(seq += 1)}`
const run = (s: State, ...entries: Entry[]) => entries.reduce((acc, e) => record(acc, e, id), s)

const bonus: PaidEntry = {
  type: 'paid',
  date: '2026-12-31',
  time: '10:00',
  flowId: 's-bonus',
  parts: [
    { potId: 'p-mmf', amount: N(600_000) },
    { potId: 'p-724', amount: N(250_000), forBill: 's-fees1' },
  ],
}
const payout: MovedEntry = { type: 'moved', date: '2027-01-01', time: '09:00', from: 'p-pv', to: 'p-mmf', amount: N(406_000) }

const pot = (s: State, potId: string, now = NEW_YEAR) => derive(s, now).pots.find((p) => p.pot.id === potId)!

function keepsEveryKobo(s: State, product: Product) {
  const sim = simulate(s, product, '2027-01-01')
  const net = s.flows.filter((f) => f.status !== 'cancelled').reduce((n, f) => n + (f.kind === 'income' || f.kind === 'return' ? 1 : -1) * effective(f).amount, 0)
  const end = s.settings.end
  expect(Math.abs(sim.balanceOn(end) - (net + sim.interestBy(end)))).toBeLessThan(200)
}

describe('I moved my own money: a SafeLock payout', () => {
  const before = withBonus()
  const after = run(before, payout)

  it('never raises the total by more than the extra interest PiggyVest paid', () => {
    const rise = derive(after, NEW_YEAR).total.value - derive(before, NEW_YEAR).total.value
    expect(rise).toBeGreaterThanOrEqual(0)
    expect(rise).toBeLessThan(N(1_000))
  })

  it('empties PiggyVest and never shows a negative "put in"', () => {
    const pv = pot(after, 'p-pv')
    expect(pv.value).toBe(0)
    expect(pv.principal).toBe(0)
  })

  it('settles nothing in the plan, so the next savings stay planned', () => {
    expect(after.flows.find((f) => f.id === 's-sal-1')!.status).toBe('planned')
    expect(after.txns.filter((t) => t.moveId).length).toBe(2)
  })

  it('stops the plan asking for the payout again', () => {
    const asks = (s: State) => derive(s, NEW_YEAR).sim.ledger.filter((r) => r.kind === 'invest' && r.status === 'planned' && r.note?.includes('SafeLock payout'))
    expect(asks(before)).toHaveLength(1)
    expect(asks(after)).toHaveLength(0)
    expect(derive(after, NEW_YEAR).comingUp.some((r) => r.kind === 'maturity')).toBe(false)
  })

  it('works for a withdrawal and a deposit logged on their own, with no link', () => {
    const s = structuredClone(after)
    s.txns.forEach((t) => delete t.moveId)
    expect(derive(s, NEW_YEAR).sim.ledger.some((r) => r.kind === 'invest' && r.status === 'planned' && r.note?.includes('SafeLock payout'))).toBe(false)
  })

  it.each(['mmf', 'fund724', 'piggyvest'] as Product[])('%s keeps every kobo', (product) => keepsEveryKobo(after, product))

  it('moving only part of it leaves the rest to send', () => {
    const s = run(before, { ...payout, amount: N(200_000) })
    const left = derive(s, NEW_YEAR).sim.ledger.find((r) => r.kind === 'invest' && r.status === 'planned' && r.note?.includes('SafeLock payout'))!
    expect(left.amount).toBeGreaterThan(N(205_000))
    expect(left.amount).toBeLessThan(N(206_000))
    keepsEveryKobo(s, 'mmf')
  })

  it('leaves another SafeLock in the same pot alone', () => {
    const s = structuredClone(before)
    s.txns.push({ id: 't-other', potId: 'p-pv', type: 'deposit', date: '2026-12-10', amount: N(300_000), lockUntil: '2027-03-01' })
    const view = pot(run(s, payout), 'p-pv')
    expect(view.matured).toBeUndefined()
    expect(view.holdings.map((h) => h.txnId)).toEqual(['t-other'])
    expect(view.value).toBeGreaterThan(N(300_000))
  })
})

describe('a payout and a saving due in the same send', () => {
  const s = withBonus()
  s.flows.push({ id: 's-jan4', kind: 'income', amount: N(100_000), date: '2027-01-04', reason: 'Gift', status: 'planned' })

  it('paying in the saving does not hide the payout', () => {
    const now = at('2027-01-04T09:00:00Z')
    const paid = run(s, { type: 'paid', date: '2027-01-04', time: '09:00', flowId: 's-jan4', parts: [{ potId: 'p-mmf', amount: N(100_000) }] })
    const left = derive(paid, now).sim.ledger.filter((r) => r.kind === 'invest' && r.status === 'planned' && r.date === '2027-01-04')
    expect(left.map((r) => r.note)).toEqual(['SafeLock payout'])
  })

  it('moving the payout does not hide the saving', () => {
    const left = derive(run(s, payout), NEW_YEAR).sim.ledger.filter((r) => r.kind === 'invest' && r.status === 'planned' && r.date === '2027-01-04')
    expect(left.map((r) => [r.note, r.amount])).toEqual([['Gift', N(100_000)]])
  })
})

describe('I got paid: one pay, two places', () => {
  const s = run(withBonus(), bonus)

  it('marks the pay done with everything that came in', () => {
    const f = s.flows.find((x) => x.id === 's-bonus')!
    expect(f.status).toBe('done')
    expect(f.actual?.amount).toBe(N(850_000))
  })

  it('pays the bill from the money set aside, even if the bill moves later', () => {
    const bill = (st: State) => derive(st, NEW_YEAR).bills.find((b) => b.flowId === 's-fees1')!
    expect(bill(s).viaFund724).toBe(N(250_000))
    expect(bill(s).tone).toBe('green')
    expect(bill(s).fromProduct).toBe(0)
    const later = structuredClone(s)
    later.flows.find((f) => f.id === 's-fees1')!.date = '2027-01-25'
    expect(bill(later).viaFund724).toBe(N(250_000))
  })

  it('sends only the rest to the MMF, and nothing is left to do for it', () => {
    const sent = derive(s, NEW_YEAR).sim.ledger.filter((r) => r.date === '2026-12-31' && (r.kind === 'invest' || r.kind === 'divert'))
    expect(sent.map((r) => [r.kind, r.amount, r.status]).sort()).toEqual([
      ['divert', N(250_000), 'done'],
      ['invest', N(600_000), 'done'],
    ])
  })

  it('counts both places in plan vs reality, even a pot outside the plan', () => {
    expect(derive(s, NEW_YEAR).planVsReality.gap).toBe(N(150_000))
  })

  it.each(['mmf', 'fund724', 'piggyvest'] as Product[])('%s keeps every kobo', (product) => keepsEveryKobo(s, product))

  it('more of the same pay adds to it', () => {
    const more = run(s, { type: 'paid', date: '2027-01-01', time: '09:00', flowId: 's-bonus', parts: [{ potId: 'p-mmf', amount: N(50_000) }] })
    expect(more.flows.find((f) => f.id === 's-bonus')!.actual?.amount).toBe(N(900_000))
  })

  it('pay that was never planned joins the plan as done', () => {
    const extra = run(withBonus(), { type: 'paid', date: '2026-12-30', time: '09:00', name: 'Gift', parts: [{ potId: 'p-mmf', amount: N(20_000) }] })
    expect(extra.flows.find((f) => f.reason === 'Gift')).toMatchObject({ kind: 'income', status: 'done', amount: N(20_000) })
  })
})

describe('I paid a bill', () => {
  const now = at('2027-01-11T09:00:00Z')
  const s = run(withBonus(), bonus, { type: 'bill', date: '2027-01-11', time: '09:00', potId: 'p-724', flowId: 's-fees1', amount: N(250_000) })

  it('marks the bill done and takes the money out of its pot', () => {
    expect(s.flows.find((f) => f.id === 's-fees1')!.status).toBe('done')
    expect(pot(s, 'p-724', now).value).toBeLessThan(N(2_000))
    expect(derive(s, now).planVsReality.status).not.toBe('to put in')
    keepsEveryKobo(s, 'mmf')
  })
})

describe('the whole day: pay split in two, then the payout', () => {
  const start = withBonus()
  const s = run(start, bonus, payout)
  const d = derive(s, NEW_YEAR)

  it('the total is the old money plus the pay, and the payout is not counted again', () => {
    const was = derive(start, NEW_YEAR).total.value
    expect(d.total.value - was).toBeGreaterThanOrEqual(N(850_000))
    expect(d.total.value - was).toBeLessThan(N(852_000))
  })

  it('the payout is on its way: not in what shows today, and not earning', () => {
    expect(d.total.onTheWay).toBe(N(406_000))
    expect(d.total.landed).toBe(d.total.value - N(406_000))
    const withoutIt = derive(run(start, bonus), NEW_YEAR)
    expect(d.total.perDay).toBe(withoutIt.total.perDay)
  })

  it('it has landed on its value date, or as soon as you say it shows', () => {
    expect(derive(s, at('2027-01-04T09:00:00Z')).total.onTheWay).toBe(0)
    const shown = { ...s, txns: s.txns.map((t) => (t.potId === 'p-mmf' && t.date === '2027-01-01' ? { ...t, landed: true } : t)) }
    const after = derive(shown, NEW_YEAR)
    expect(after.total.onTheWay).toBe(0)
    expect(after.total.perDay).toBe(d.total.perDay)
  })
})

describe('left-over interest', () => {
  it('a few naira left in Fund 724 is never the next move', () => {
    const s = withBonus()
    s.flows = s.flows.filter((f) => f.id !== 's-bonus' && f.id !== 's-nov')
    s.txns = s.txns.filter((t) => t.id !== 't-pv')
    s.flows.push({ id: 's-gift', kind: 'income', amount: N(250_000), date: '2027-01-11', arrivesOn: '2026-12-31', reason: 'Gift', status: 'planned' })
    const paid = run(s, { type: 'paid', date: '2026-12-31', time: '09:00', flowId: 's-gift', parts: [{ potId: 'p-724', amount: N(250_000) }] })
    const d = derive(paid, NEW_YEAR)
    expect(d.sim.ledger.find((r) => r.kind === 'invest' && r.date === '2027-01-11')!.amount).toBeLessThan(N(5_000))
    expect(d.nextMove?.date).toBe('2027-02-01')
  })
})

describe('before saving', () => {
  const s = withBonus()

  it('asks if new money is really the SafeLock payout', () => {
    const p = preview(s, { type: 'paid', date: '2027-01-01', time: '09:00', flowId: 's-sal-1', parts: [{ potId: 'p-mmf', amount: N(406_000) }] }, NEW_YEAR)
    expect(p.ask?.kind).toBe('payout')
    expect(p.ask?.text).toContain('PiggyVest')
  })

  it('does not ask once the payout has been moved, or for an amount nowhere near it', () => {
    const entry: PaidEntry = { type: 'paid', date: '2027-01-01', time: '09:00', name: 'Gift', parts: [{ potId: 'p-mmf', amount: N(410_000) }] }
    expect(preview(run(s, payout), entry, NEW_YEAR).ask).toBeUndefined()
    expect(preview(s, { ...entry, parts: [{ potId: 'p-mmf', amount: N(90_000) }] }, NEW_YEAR).ask).toBeUndefined()
  })

  it('asks when the same money seems to be logged twice', () => {
    expect(preview(run(s, bonus), bonus, NEW_YEAR).ask?.kind).toBe('twice')
  })

  it('shows the total before and after', () => {
    const paid = preview(s, bonus, NEW_YEAR)
    expect(paid.after - paid.before).toBeGreaterThanOrEqual(N(850_000))
    const moved = preview(s, payout, NEW_YEAR)
    expect(moved.after - moved.before).toBeLessThan(N(1_000))
  })

  it('refuses to take out more than is there, or a lock that has not matured', () => {
    expect(preview(s, { ...payout, amount: N(900_000) }, NEW_YEAR).error).toContain('₦405,')
    expect(preview(s, { ...payout, date: '2026-12-20', amount: N(400_000) }, at('2026-12-20T09:00:00Z')).error).toContain('Fri 1 Jan')
  })
})

describe('Mark as done opens the right answer', () => {
  it('a SafeLock payout is my own money, moving out of PiggyVest', () => {
    const s = withBonus()
    const row = derive(s, NEW_YEAR).sim.ledger.find((r) => r.kind === 'invest' && r.note?.includes('SafeLock payout'))!
    expect(startFrom(s, derive(s, NEW_YEAR), row)).toMatchObject({ type: 'moved', from: 'p-pv', to: 'p-mmf', amount: row.amount })
  })

  it('savings due early go into Fund 724 as pay', () => {
    const s = sampleState()
    s.pots.push({ id: 'p-724', name: 'GT Fund 724', product: 'fund724', inPlan: false })
    const d = derive(s, at('2026-12-24T09:00:00Z'))
    expect(startFrom(s, d, d.nextMove!)).toEqual({ type: 'paid', flowId: 's-dec', parts: [{ potId: 'p-724', amount: N(400_000) }] })
  })

  it('a request from the MMF is for its bill', () => {
    const s = sampleState()
    const d = derive(s, at('2026-12-24T09:00:00Z'))
    const row = d.sim.ledger.find((r) => r.kind === 'request')!
    expect(startFrom(s, d, row)).toEqual({ type: 'bill', flowId: 's-rent', potId: 'p-mmf', amount: N(2_600_000) })
  })

  it('savings waiting in Fund 724 are still to be sent when their day comes', () => {
    const s = sampleState()
    s.pots.push({ id: 'p-724', name: 'GT Fund 724', product: 'fund724', inPlan: false })
    s.flows = s.flows.filter((f) => f.id !== 's-back' && f.id !== 's-fees1' && f.id !== 's-nov')
    s.txns = s.txns.filter((t) => t.id !== 't-pv')
    const parked = run(s, { type: 'paid', date: '2026-12-24', time: '09:00', flowId: 's-dec', parts: [{ potId: 'p-724', amount: N(400_000) }] })
    const now = at('2027-01-04T09:00:00Z')
    const d = derive(parked, now)
    expect(d.nextMove).toMatchObject({ kind: 'invest', date: '2027-01-04' })
    expect(startFrom(parked, d, d.nextMove!)).toMatchObject({ type: 'moved', from: 'p-724', to: 'p-mmf' })
    const sent = run(parked, { type: 'moved', date: '2027-01-04', time: '09:00', from: 'p-724', to: 'p-mmf', amount: N(401_000) })
    expect(derive(sent, now).nextMove?.date).not.toBe('2027-01-04')
  })
})

describe("does the provider's balance match?", () => {
  const s = run(withBonus(), bonus, payout)
  const units = N(5_000_000) + N(600_000)
  // 31 days on ₦5m and 1 on the bonus, a little above the quoted 17%.
  const interest = Math.round((N(5_000_000) * 0.173 * 31 + N(600_000) * 0.173) / 365)

  it('matches with the payout still on its way, and counts the dividend once', () => {
    const r = matchBalance(s, 'p-mmf', units + interest, NEW_YEAR)
    expect(r.ok).toBe(true)
    expect(r.notShowing.map((t) => t.amount)).toEqual([N(406_000)])
    const after = run(s, { type: 'check', potId: 'p-mmf', balance: units + interest, date: '2027-01-01' })
    const view = pot(after, 'p-mmf', at('2026-12-31T23:00:00Z'))
    expect(view.value).toBe(units + interest + N(406_000))
    expect(view.onTheWay).toBe(N(406_000))
  })

  it('matches once it has landed, and says so', () => {
    const shown = units + interest + N(406_000)
    const r = matchBalance(s, 'p-mmf', shown, NEW_YEAR)
    expect(r.ok && r.notShowing.length === 0).toBe(true)
    const after = run(s, { type: 'check', potId: 'p-mmf', balance: shown, date: '2027-01-01' })
    const view = pot(after, 'p-mmf', at('2026-12-31T23:00:00Z'))
    expect(view.value).toBe(shown)
    expect(view.onTheWay).toBe(0)
  })

  it("matches a balance that already has today's interest in it, without counting today twice", () => {
    const evening = at('2027-01-01T21:00:00Z')
    const checked = run(s, { type: 'check', potId: 'p-mmf', balance: units + interest, date: '2027-01-01' })
    const before = pot(checked, 'p-mmf', evening)
    const shown = before.value - before.onTheWay
    expect(shown - (units + interest)).toBeGreaterThan(N(1_500))
    const r = matchBalance(checked, 'p-mmf', shown, evening)
    expect(r.ok).toBe(true)
    expect(r.notShowing.map((t) => t.amount)).toEqual([N(406_000)])
    const after = pot(run(checked, { type: 'check', potId: 'p-mmf', balance: shown, date: '2027-01-01' }), 'p-mmf', evening)
    expect(Math.abs(after.value - before.value)).toBeLessThanOrEqual(1)
  })

  it('says what looks wrong when it does not match', () => {
    const less = matchBalance(s, 'p-mmf', units + interest - N(300_000), NEW_YEAR)
    expect(less.ok).toBe(false)
    expect(less.problem).toContain('less')
    const more = matchBalance(s, 'p-724', N(250_000 + 90_500), NEW_YEAR)
    expect(more.ok).toBe(false)
    expect(more.problem).toContain('₦90,')
    expect(more.problem).toContain('more')
  })

  it('points at money logged twice', () => {
    const twice = run(s, payout)
    const r = matchBalance(twice, 'p-724', N(250_000), NEW_YEAR)
    expect(r.ok).toBe(true)
    const mmf = { ...twice, txns: twice.txns.map((t) => ({ ...t, landed: true })) }
    expect(matchBalance(mmf, 'p-mmf', units + interest + N(406_000), NEW_YEAR).problem).toContain('twice')
  })

  it('is ignored if the money it was based on is deleted later', () => {
    const shown = units + interest + N(406_000)
    const checked = run(s, { type: 'check', potId: 'p-mmf', balance: shown, date: '2027-01-01' })
    const gone = { ...checked, txns: checked.txns.filter((t) => !(t.potId === 'p-mmf' && t.type === 'deposit' && t.date === '2027-01-01')) }
    const view = pot(gone, 'p-mmf')
    expect(view.statements).toHaveLength(0)
    expect(view.value).toBeLessThan(units + N(110_000))
  })
})
