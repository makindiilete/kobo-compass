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
 *
 * Money sent to the MMF is "on its way" until its value date, or until you say the
 * provider's app shows it. It is yours either way, but it earns nothing until then.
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
  /** The implied rate, when it differs from the rate in use and is close enough to be a real one: worth adding to the rate history. */
  newRate?: number
  days: number
}

export interface PotView {
  pot: Pot
  /** Money put in less money taken out (kobo). Interest taken out is not money you put in, so this never goes below zero. */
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
  /** Part of `value` that was sent but has not landed yet (kobo). */
  onTheWay: Kobo
  /** The deposits still on their way, with the day each one lands. */
  coming: { txnId: string; amount: Kobo; landsOn: IsoDate }[]
  /** PiggyVest: money from SafeLocks that have matured and is waiting for you to move it. */
  matured?: { amount: Kobo; since: IsoDate }
  /** Interest worked out since the provider's figure was last checked (kobo). */
  unchecked: Kobo
}

/** How far the app's estimate may sit from the provider's figure and still count as a match. */
export function matchTolerance(unchecked: Kobo): Kobo {
  return Math.max(100_000, Math.round(unchecked * 0.15))
}

/** A statement further than this from the rate in use (points) holds interest from other money, not a new rate. */
const MAX_RATE_MOVE = 3

/** PiggyVest pays a little more or less than worked out: this close to a whole lock is the whole lock. */
export const PAYOUT_TOLERANCE = 0.02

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
  let unchecked = 0

  const valueDateOf = (t: PotTxn) => (product === 'piggyvest' ? t.date : cal.valueDate(t.date, t.time, s.cutoff))

  if (txns.length === 0) {
    return { pot, principal: 0, units: 0, interest: 0, value: 0, perDay: 0, rate: rateOn(state.rates, product, today), holdings: [], statements: [], txns, onTheWay: 0, coming: [], unchecked: 0 }
  }

  /** What a lock has earned by `d` (it stops at maturity). */
  const lockInterest = (h: Live, d: IsoDate) => {
    const until = h.until && h.until < d ? h.until : d
    return dailyInterest(h.amount, h.rate ?? 0) * tax * Math.max(0, toDay(until) - toDay(h.valueDate))
  }

  /** Takes money out and returns how much of it was interest. */
  const take = (amount: number, d: IsoDate): number => {
    if (product === 'piggyvest') {
      // A payout is one whole lock: its own money and its own interest, never another lock's.
      let left = amount
      let interest = 0
      const matured = live.filter((h) => h.amount > 0 && h.until && h.until <= d).sort((a, b) => (a.until! < b.until! ? -1 : 1))
      for (const h of matured) {
        if (left <= 0) break
        const earned = Math.min(accrued, lockInterest(h, d))
        const full = h.amount + earned
        const part = left >= full * (1 - PAYOUT_TOLERANCE) ? 1 : left / full
        h.amount -= h.amount * part
        accrued -= earned * part
        interest += earned * part
        left -= full * part
      }
      if (left <= amount * PAYOUT_TOLERANCE) return interest + Math.max(0, left)
      amount = left
    }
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
    return fromInterest
  }

  /**
   * The interest a whole-balance check implies: the balance, plus what it does not show yet, less what
   * it already shows early, less the units. Undefined when the money it was based on has since been
   * edited or deleted, so an old check can never put a wrong figure back.
   */
  const interestFromBalance = (t: PotTxn): number | undefined => {
    const signed = (ids: string[] | undefined): number | undefined => {
      let sum = 0
      for (const id of ids ?? []) {
        const x = txns.find((y) => y.id === id)
        if (!x) return undefined
        sum += x.type === 'deposit' ? x.amount : -x.amount
      }
      return sum
    }
    const missing = signed(t.missing)
    const seen = signed(t.seen)
    if (missing === undefined || seen === undefined) return undefined
    const shown = t.balance! + missing - seen - live.reduce((n, h) => n + h.amount, 0)
    return shown < -100 || Math.abs(shown - accrued) > 2 * matchTolerance(unchecked) ? undefined : Math.max(0, shown)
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
        principal = Math.max(0, principal - (t.amount - take(t.amount, d)))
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
    unchecked += dayInterest * share
    unitsDays += earningUnits * share

    // A statement replaces the estimate up to its posted date.
    for (const t of txns) {
      if (t.type !== 'statement' || (t.postedTo ?? t.date) !== d) continue
      const days = lastPosted ? toDay(d) - toDay(lastPosted) : toDay(d) - toDay(live[0]?.valueDate ?? d) + 1
      const avgUnits = days > 0 ? unitsDays / days : 0
      const shown = t.balance === undefined ? t.amount : interestFromBalance(t)
      if (shown === undefined) continue
      const implied = impliedRate(avgUnits, shown - (accrued - sinceStatement), days)
      const gap = Math.abs(implied - rateOn(state.rates, product, d))
      statements.push({
        txnId: t.id,
        postedTo: d,
        actual: Math.round(shown),
        expected: Math.round(accrued),
        impliedRate: implied,
        newRate: gap >= 0.05 && gap <= MAX_RATE_MOVE ? implied : undefined,
        days,
      })
      accrued = shown
      unchecked = 0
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
  const landed = new Set(txns.filter((t) => t.landed).map((t) => t.id))
  const coming =
    product === 'mmf' && !pot.closed
      ? live.filter((h) => h.amount > 0.5 && h.valueDate > today && h.date < h.valueDate && !h.txnId.startsWith('dividend-') && !landed.has(h.txnId)).map((h) => ({ txnId: h.txnId, amount: Math.round(h.amount), landsOn: h.valueDate }))
      : []
  const ripe = product === 'piggyvest' && !pot.closed ? live.filter((h) => h.amount > 0.5 && h.until && h.until <= today) : []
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
    onTheWay: coming.reduce((n, c) => n + c.amount, 0),
    coming,
    matured:
      ripe.length > 0
        ? { amount: Math.round(ripe.reduce((n, h) => n + h.amount + lockInterest(h, today), 0)), since: ripe.map((h) => h.until!).sort()[0] }
        : undefined,
    unchecked: Math.round(unchecked),
  }
}

export function valuePots(state: State, today: IsoDate, fraction = 0): PotView[] {
  return state.pots.map((p) => valuePot(state, p, today, fraction))
}
