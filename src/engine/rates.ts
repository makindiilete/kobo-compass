import type { IsoDate, Product, RateEntry } from './types'

/**
 * The yearly rate (percent) in force for a product on a date: the most recent
 * entry that starts on or before the date. When two start on the same date, the
 * one added last wins. Before the first entry, the first entry applies.
 */
export function rateOn(rates: RateEntry[], product: Product, date: IsoDate): number {
  let best: RateEntry | undefined
  let first: RateEntry | undefined
  for (const r of rates) {
    if (r.product !== product || r.replaced) continue
    if (!first || r.from < first.from) first = r
    if (r.from <= date && (!best || r.from >= best.from)) best = r
  }
  return (best ?? first)?.rate ?? 0
}

/** Kobo of interest one day earns on `principal` at `ratePercent` a year. */
export function dailyInterest(principal: number, ratePercent: number): number {
  return (principal * ratePercent) / 100 / 365
}

/**
 * The yearly rate a statement implies: interest earned on a steady principal
 * over a number of days.
 */
export function impliedRate(principal: number, interest: number, days: number): number {
  if (principal <= 0 || days <= 0) return 0
  return (interest / principal / days) * 365 * 100
}
