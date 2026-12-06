import { describe, expect, it } from 'vitest'
import { dailyInterest, impliedRate, rateOn } from './rates'
import type { RateEntry } from './types'

const rates: RateEntry[] = [
  { id: 'a', product: 'mmf', from: '2026-12-01', rate: 17, source: 'quoted', replaced: true },
  { id: 'b', product: 'mmf', from: '2026-12-01', rate: 16.5, source: 'statement' },
  { id: 'c', product: 'mmf', from: '2027-03-01', rate: 15, source: 'manual' },
  { id: 'd', product: 'fund724', from: '2026-11-01', rate: 15, source: 'quoted' },
]

describe('rateOn', () => {
  it('ignores replaced entries', () => {
    expect(rateOn(rates, 'mmf', '2026-12-10')).toBe(16.5)
  })
  it('uses the latest entry that has started', () => {
    expect(rateOn(rates, 'mmf', '2027-02-28')).toBe(16.5)
    expect(rateOn(rates, 'mmf', '2027-03-01')).toBe(15)
  })
  it('falls back to the first entry before any has started', () => {
    expect(rateOn(rates, 'mmf', '2026-01-01')).toBe(16.5)
  })
})

describe('interest maths', () => {
  it('daily interest is balance × rate ÷ 365', () => {
    expect(dailyInterest(36_500_000, 10)).toBeCloseTo(10_000)
  })
  it('a statement implies the rate back', () => {
    const interest = dailyInterest(100_000_000, 18) * 4
    expect(impliedRate(100_000_000, interest, 4)).toBeCloseTo(18)
  })
})
