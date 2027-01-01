import { describe, expect, it } from 'vitest'
import { valuePot } from './pots'
import { sampleState } from './sample'

describe('pots', () => {
  it('a statement corrects the MMF and reveals the real rate', () => {
    const s = sampleState()
    // 4 days at 16% instead of the quoted 17%
    const real = Math.round((5_000_000_00 * 0.16 * 4) / 365)
    s.txns.push({ id: 'st', potId: 'p-mmf', type: 'statement', date: '2026-12-05', amount: real, postedTo: '2026-12-04' })
    const v = valuePot(s, s.pots[0], '2026-12-05')
    expect(v.statements[0].impliedRate).toBeCloseTo(16, 1)
    expect(v.interest).toBe(real)
  })

  it('offers a statement as a new rate only when it could be one', () => {
    const s = sampleState()
    const check = (percent: number) => {
      const amount = Math.round((5_000_000_00 * (percent / 100) * 4) / 365)
      return valuePot({ ...s, txns: [...s.txns, { id: 'st', potId: 'p-mmf', type: 'statement', date: '2026-12-05', amount, postedTo: '2026-12-04' }] }, s.pots[0], '2026-12-05').statements[0].newRate
    }
    expect(check(16)).toBeCloseTo(16, 1)
    // 66% is interest left over from money that has since moved, not a rate.
    expect(check(66)).toBeUndefined()
    // Already the rate in use: nothing to add.
    expect(check(17)).toBeUndefined()
  })

  it('a SafeLock shows its payout after tax', () => {
    const s = sampleState()
    const v = valuePot(s, s.pots[1], '2026-12-06')
    const interest = ((400_000_00 * 0.16 * 35) / 365) * 0.9
    expect(v.holdings[0].payout).toBe(Math.round(400_000_00 + interest))
  })

  it('each MMF deposit is locked for 30 days', () => {
    const s = sampleState()
    const v = valuePot(s, s.pots[0], '2026-12-06')
    expect(v.holdings[0].until).toBe('2026-12-31')
  })
})
