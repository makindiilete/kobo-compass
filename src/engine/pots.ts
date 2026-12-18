import { addDays, fromDay, isQuarterEnd, toDay, WorkCalendar } from './calendar'
import { dailyInterest, impliedRate, rateOn } from './rates'
import type { IsoDate, Kobo, Pot, PotTxn, State } from './types'

/**
 * The real money in each pot, from the transactions you logged (never from the plan).
 *
 * - MMF: units earn daily from their value date; a statement replaces the estimate
 *   up to its "posted to" date; the quarter-end dividend turns interest into units.
 * - Fund 724: simple daily interest on what you put in.
 * - PiggyVest: each deposit is its own SafeLock, earning (rate less tax) until it matures.
 */

export interface Holding {
  txnId: string
  /** The day it was sent. */
  date: IsoDate
  /** The day it starts earning. */
  valueDate: IsoDate
  /** What is still in it (kobo). */
  amount: Kobo
  /** MMF: can't be withdrawn before this day (30-day rule). PiggyVest: the maturity day. */
  until?: IsoDate
  /** PiggyVest: what it pays at maturity, after tax. */
  payout?: Kobo
}

export interface StatementCheck {
  txnId: string
  postedTo: IsoDate
  /** Interest the provider shows (kobo). */
  actual: Kobo
  /** What the app had worked out for the same days (kobo). */
  expected: Kobo
  /** The yearly rate the statement implies, on the units held over those days. */
  impliedRate: number
  days: number
}

export interface PotView {
  pot: Pot
  /** Money put in less money taken out (kobo). */
  principal: Kobo
  /** Current holdings total (for MMF, includes reinvested quarter-end dividends). */
  units: Kobo
  /** Interest so far, including today's part-day (kobo). */
  interest: Kobo
  value: Kobo
  /** What a full day earns at today's balance (kobo). */
  perDay: Kobo
  rate: number
  holdings: Holding[]
  statements: StatementCheck[]
  txns: PotTxn[]
}

interface Live {
  amount: number
  valueDate: IsoDate
  date: IsoDate
  txnId: string
  until?: IsoDate
  rate?: number
}

/**
 * Values one pot on `today`. `fraction` is how much of today has passed (0–1),
 * so the live total ticks up during the day.
 */
export function valuePot(state: State, pot: Pot, today: IsoDate, fraction = 0): PotView {
  const cal = new WorkCalendar(state.holidays)
  const s = state.settings
  const txns = state.txns.filter((t) => t.potId === pot.id).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const product = pot.product
  const tax = product === 'piggyvest' ? 1 - s.piggyvestTaxPercent / 100 : 1

  const live: Live[] = []
  let accrued = 0
  let principal = 0
  const statements: StatementCheck[] = []
  // interest the app worked out since the last statement, per day, to compare against the next one
  let sinceStatement = 0
  let unitsDays = 0
  let lastPosted: IsoDate | undefined

  const valueDateOf = (t: PotTxn) => (product === 'piggyvest' ? t.date : cal.valueDate(t.date, t.time, s.cutoff))

  if (txns.length === 0) {
    return { pot, principal: 0, units: 0, interest: 0, value: 0, perDay: 0, rate: rateOn(state.rates, product, today), holdings: [], statements: [], txns }
  }

  const take = (amount: number) => {
    // Interest first (it is what a withdrawal spends first), then oldest money first.
    const fromInterest = Math.min(accrued, product === 'mmf' ? 0 : amount)
    accrued -= fromInterest
    let left = amount - fromInterest
    for (const h of live) {
      if (left <= 0) break
      const t = Math.min(h.amount, left)
      h.amount -= t
      left -= t
    }
    if (left > 0) accrued = Math.max(0, accrued - left)
  }

  const first = toDay(txns[0].date)
  const last = toDay(today)
  for (let n = first; n <= last; n += 1) {
    const d = fromDay(n)
    for (const t of txns) {
      if (t.date !== d) continue
      if (t.type === 'deposit') {
        principal += t.amount
        live.push({
          amount: t.amount,
          date: t.date,
          valueDate: valueDateOf(t),
          txnId: t.id,
          until: product === 'mmf' ? addDays(valueDateOf(t), s.mmfMinHoldDays) : t.lockUntil,
          rate: product === 'piggyvest' ? rateOn(state.rates, 'piggyvest', t.date) : undefined,
        })
      } else if (t.type === 'withdraw') {
        principal -= t.amount
        take(t.amount)
      }
    }

    const share = n === last ? fraction : 1
    let dayInterest = 0
    let earningUnits = 0
    for (const h of live) {
      if (h.amount <= 0 || h.valueDate > d) continue
      if (product === 'piggyvest' && h.until && d >= h.until) continue
      const rate = h.rate ?? rateOn(state.rates, product, d)
      dayInterest += dailyInterest(h.amount, rate) * tax
      earningUnits += h.amount
    }
    accrued += dayInterest * share
    sinceStatement += dayInterest * share
    unitsDays += earningUnits * share

    // A statement replaces the estimate up to its posted date.
    for (const t of txns) {
      if (t.type !== 'statement' || (t.postedTo ?? t.date) !== d) continue
      const days = lastPosted ? toDay(d) - toDay(lastPosted) : toDay(d) - toDay(live[0]?.valueDate ?? d) + 1
      const avgUnits = days > 0 ? unitsDays / days : 0
      statements.push({
        txnId: t.id,
        postedTo: d,
        actual: t.amount,
        expected: Math.round(accrued),
        impliedRate: impliedRate(avgUnits, t.amount - (accrued - sinceStatement), days),
        days,
      })
      accrued = t.amount
      sinceStatement = 0
      unitsDays = 0
      lastPosted = d
    }

    if (product === 'mmf' && isQuarterEnd(d) && n !== last && accrued > 0) {
      live.push({ amount: accrued, date: d, valueDate: addDays(d, 1), txnId: `dividend-${d}`, until: addDays(d, 1) })
      accrued = 0
      sinceStatement = 0
      unitsDays = 0
      lastPosted = d
    }
  }

  const rate = rateOn(state.rates, product, today)
  const holdings: Holding[] = live
    .filter((h) => h.amount > 0.5)
    .map((h) => ({
      txnId: h.txnId,
      date: h.date,
      valueDate: h.valueDate,
      amount: Math.round(h.amount),
      until: h.until,
      payout:
        product === 'piggyvest' && h.until
          ? Math.round(h.amount + dailyInterest(h.amount, h.rate ?? rate) * tax * (toDay(h.until) - toDay(h.valueDate)))
          : undefined,
    }))

  const holdingTotal = live.reduce((n, h) => n + h.amount, 0)
  const earningToday = live
    .filter((h) => h.amount > 0 && h.valueDate <= today && !(product === 'piggyvest' && h.until && today >= h.until))
    .reduce((n, h) => n + dailyInterest(h.amount, h.rate ?? rate) * tax, 0)

  // PiggyVest interest already earned by matured locks is part of the value.
  const value = pot.closed ? 0 : Math.round(holdingTotal + accrued)
  return {
    pot,
    principal: pot.closed ? 0 : Math.round(principal),
    units: pot.closed ? 0 : Math.round(holdingTotal),
    interest: pot.closed ? 0 : Math.round(accrued),
    value,
    perDay: pot.closed ? 0 : Math.round(earningToday),
    rate,
    holdings: pot.closed ? [] : holdings,
    statements,
    txns,
  }
}

export function valuePots(state: State, today: IsoDate, fraction = 0): PotView[] {
  return state.pots.map((p) => valuePot(state, p, today, fraction))
}
