import { describe, expect, it } from 'vitest'
import { cutoffBanner, derive, planVsReality } from './derive'
import { sampleState } from './sample'
import type { State } from './types'

const at = (iso: string) => new Date(iso) // Lagos is UTC+1

/** Log the early return of the holiday money: what the user does on the Pots page. */
function returnEarly(state: State, date: string, time: string): State {
  const s = structuredClone(state)
  const back = s.flows.find((f) => f.id === 's-back')!
  back.status = 'done'
  back.actual = { date, time, amount: back.amount }
  s.txns.push({ id: 't-back', potId: 'p-mmf', type: 'deposit', date, time, amount: back.amount, settles: 's-back' })
  return s
}

describe('plan vs reality counts money in and out only', () => {
  it('is on track when what you put in matches the plan', () => {
    const r = planVsReality(sampleState(), '2026-12-06')
    expect(r.planned).toBe(5_400_000_00)
    expect(r.actual).toBe(5_400_000_00)
    expect(r.status).toBe('on track')
  })

  it('never says "behind" because a rate changed', () => {
    const s = sampleState()
    s.rates.push({ id: 'low', product: 'mmf', from: '2026-12-02', rate: 12, source: 'statement' })
    expect(planVsReality(s, '2026-12-06').status).toBe('on track')
  })

  it('shows money still to put in when a planned deposit is not logged', () => {
    const r = planVsReality(sampleState(), '2027-01-02')
    expect(r.status).toBe('to put in')
    expect(r.pending.map((f) => f.id)).toEqual(expect.arrayContaining(['s-back', 's-dec', 's-fees1']))
  })
})

describe('change of mind: return the money early', () => {
  const before = derive(sampleState(), at('2026-12-06T10:00:00Z'))
  const after = derive(returnEarly(sampleState(), '2026-12-06', '11:00'), at('2026-12-06T10:00:00Z'))

  it('the deposit made on Sunday earns from Monday', () => {
    const send = after.sim.ledger.find((r) => r.kind === 'invest' && r.date === '2026-12-07')!
    expect(send.amount).toBe(500_000_00)
    expect(send.moved?.why).toBe('Sunday')
    expect(send.status).toBe('done')
  })

  it('the January send drops by the money already returned', () => {
    const jan = (d: typeof before) => d.sim.ledger.find((r) => r.kind === 'invest' && r.date === '2027-01-04')!.amount
    expect(jan(before) - jan(after)).toBeGreaterThan(500_000_00 - 100_00)
    expect(jan(before) - jan(after)).toBeLessThan(500_000_00 + 100_00)
  })

  it('every menu moves: total, the year, compare and plan vs reality', () => {
    expect(after.total.value - before.total.value).toBeGreaterThanOrEqual(500_000_00)
    expect(after.year.interest.mmf).toBeGreaterThan(before.year.interest.mmf)
    expect(after.compareOn('2027-06-30').interest.fund724).toBeGreaterThan(before.compareOn('2027-06-30').interest.fund724)
    expect(after.planVsReality.status).toBe('on track')
  })
})

describe('Today', () => {
  const d = derive(sampleState(), at('2026-12-06T10:00:00Z'))

  it('lists bills soonest first, with how each is paid', () => {
    expect(d.bills.map((b) => b.reason)).toEqual(['School fees', 'Rent', 'Car'])
    expect(d.bills[0].tone).toBe('green')
    expect(d.bills[1].tone).toBe('lime')
  })

  it('the next move is parking the salary on the 24th', () => {
    expect(d.nextMove?.kind).toBe('park')
    expect(d.nextMove?.date).toBe('2026-12-24')
  })

  it('the live total includes the part of today already earned', () => {
    const morning = derive(sampleState(), at('2026-12-06T06:00:00Z'))
    const evening = derive(sampleState(), at('2026-12-06T20:00:00Z'))
    expect(evening.total.value).toBeGreaterThan(morning.total.value)
  })
})

describe('the 2:00pm banner', () => {
  it('green before 2pm on a working day', () => {
    expect(cutoffBanner(sampleState(), at('2026-12-07T10:00:00Z')).earnsToday).toBe(true)
  })
  it('red after 2pm on a Friday: money waits until Monday', () => {
    const b = cutoffBanner(sampleState(), at('2026-12-11T14:30:00Z')) // 15:30 Lagos
    expect(b.earnsToday).toBe(false)
    expect(b.earnsFrom).toBe('2026-12-14')
    expect(b.idleDays).toBe(3)
  })
})

describe('logging the parked salary', () => {
  it('keeps it parked until January instead of investing it on the 24th', () => {
    const s = sampleState()
    s.pots.push({ id: 'p-park', name: 'Fund 724 · Salary parking', product: 'fund724', inPlan: true })
    const dec = s.flows.find((f) => f.id === 's-dec')!
    dec.status = 'done'
    dec.actual = { date: '2026-12-24', time: '09:00', amount: dec.amount, parked: true }
    s.txns.push({ id: 't-park', potId: 'p-park', type: 'deposit', date: '2026-12-24', time: '09:00', amount: dec.amount, settles: 's-dec' })
    const d = derive(s, at('2026-12-24T10:00:00Z'))
    const park = d.sim.ledger.find((r) => r.kind === 'park')!
    expect(park.status).toBe('done')
    expect(d.sim.bills.find((b) => b.flowId === 's-fees1')!.fromParked).toBe(250_000_00)
    expect(d.sim.ledger.some((r) => r.kind === 'invest' && r.date === '2027-01-04')).toBe(true)
    expect(d.planVsReality.status).toBe('on track')
  })
})

describe('next move in words', () => {
  it('explains the parked salary paying the school fees', async () => {
    const { describeMove } = await import('./describe')
    const s = sampleState()
    const d = derive(s, at('2026-12-06T10:00:00Z'))
    const m = describeMove(d.nextMove!, s, d.sim.bills)
    expect(m.title).toBe('Park your December salary, ₦400,000, in Fund 724')
    expect(m.detail).toContain('School fees (₦250,000) come out of it on Sat 2 Jan')
    expect(m.detail).toContain('The other ₦150,000 plus interest joins the MMF on Mon 4 Jan.')
  })
})
