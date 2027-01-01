import { daysBetween, monthEnds, WorkCalendar } from './calendar'
import { naira, shortDate } from './format'
import { monthlyStatements, type MonthStatement } from './monthly'
import { valuePots, type PotView } from './pots'
import { rateOn, dailyInterest } from './rates'
import { effective, parkedFrom, simulate, type BillPlan, type LedgerRow, type SimResult } from './simulate'
import type { Flow, IsoDate, Kobo, Product, State } from './types'

/**
 * Everything the menus show, worked out from the state in one go.
 * The UI calls this once per change (in a useMemo) and only reads the result.
 */

export const PRODUCTS: Product[] = ['mmf', 'fund724', 'piggyvest']

export const PRODUCT_NAMES: Record<Product, string> = {
  mmf: 'GT MMF · Quarterly',
  fund724: 'GT Fund 724',
  piggyvest: 'PiggyVest SafeLock',
}

export type BillTone = 'green' | 'lime' | 'red'

export interface BillView extends BillPlan {
  tone: BillTone
  note: string
  status: Flow['status']
}

export interface PlanVsReality {
  /** Money the current plan expected you to have put in by today, less money taken out. */
  planned: Kobo
  /** What your pots show you put in, less what you took out (interest not counted). */
  actual: Kobo
  gap: Kobo
  /** Money taken out as planned (takeOuts and bills done by today). */
  takenOut: Kobo
  status: 'on track' | 'ahead' | 'to put in'
  /** Planned money that is due but not logged yet. */
  pending: Flow[]
}

export interface CutoffBanner {
  /** Money sent right now earns from today. */
  earnsToday: boolean
  /** The day money sent now starts earning. */
  earnsFrom: IsoDate
  /** Days that money would sit without earning. */
  idleDays: number
  /** Why today is not a working day, if it isn't. */
  why?: string
  cutoff: string
}

export interface CompareRow {
  date: IsoDate
  interest: Record<Product, Kobo>
  balance: Record<Product, Kobo>
}

export interface Derived {
  today: IsoDate
  plan: Product
  sims: Record<Product, SimResult>
  sim: SimResult
  months: MonthStatement[]
  pots: PotView[]
  /** `value` is everything that is yours: `landed` (what the providers' apps show now) plus `onTheWay` (sent, not there yet, earning nothing). */
  total: { value: Kobo; perDay: Kobo; interest: Kobo; landed: Kobo; onTheWay: Kobo }
  nextMove?: LedgerRow
  comingUp: LedgerRow[]
  bills: BillView[]
  planVsReality: PlanVsReality
  year: { horizon: IsoDate; interest: Record<Product, Kobo> }
  compare: CompareRow[]
  compareOn(date: IsoDate): CompareRow
  cutoff: CutoffBanner
  /** Money in an MMF tranche that is still inside the 30-day rule. */
  lockedTranches: { potId: string; amount: Kobo; until: IsoDate }[]
}

export function derive(state: State, now: Date): Derived {
  const { today, fraction } = lagosNow(now)
  const plan = state.settings.plan
  const sims = {
    mmf: simulate(state, 'mmf', today),
    fund724: simulate(state, 'fund724', today),
    piggyvest: simulate(state, 'piggyvest', today),
  } satisfies Record<Product, SimResult>
  const sim = sims[plan]

  const pots = valuePots(state, today, fraction)
  const open = pots.filter((p) => !p.pot.closed)
  const value = open.reduce((n, p) => n + p.value, 0)
  const onTheWay = open.reduce((n, p) => n + p.onTheWay, 0)
  const total = {
    value,
    landed: value - onTheWay,
    onTheWay,
    perDay: open.reduce((n, p) => n + p.perDay, 0),
    interest: open.reduce((n, p) => n + p.interest, 0),
  }

  const upcoming = sim.ledger.filter((r) => r.date >= today && r.status === 'planned' && !isCrumbs(r))
  const nextMove = upcoming.find((r) => r.action)
  const comingUp = upcoming.filter((r) => r.kind !== 'bill').slice(0, 8)

  const flowsById = new Map(state.flows.map((f) => [f.id, f]))
  const bills = sim.bills
    .filter((b) => {
      const f = flowsById.get(b.flowId)
      return f?.kind === 'bill' && f.status === 'planned' && b.due >= today
    })
    .map((b) => billView(b, flowsById.get(b.flowId), plan, state.settings.cutoff))
    .sort((a, b) => (a.due < b.due ? -1 : 1))

  const horizon = state.settings.horizon
  const year = {
    horizon,
    interest: { mmf: sims.mmf.interestBy(horizon), fund724: sims.fund724.interestBy(horizon), piggyvest: sims.piggyvest.interestBy(horizon) },
  }

  const compareOn = (date: IsoDate): CompareRow => ({
    date,
    interest: { mmf: sims.mmf.interestBy(date), fund724: sims.fund724.interestBy(date), piggyvest: sims.piggyvest.interestBy(date) },
    balance: { mmf: sims.mmf.balanceOn(date), fund724: sims.fund724.balanceOn(date), piggyvest: sims.piggyvest.balanceOn(date) },
  })
  const compare = monthEnds(state.settings.start, state.settings.end).map(compareOn)

  const lockedTranches = pots
    .filter((p) => p.pot.product === 'mmf')
    .flatMap((p) => p.holdings.filter((h) => h.until && h.until > today).map((h) => ({ potId: p.pot.id, amount: h.amount, until: h.until! })))

  return {
    today,
    plan,
    sims,
    sim,
    months: monthlyStatements(state, sim),
    pots,
    total,
    nextMove,
    comingUp,
    bills,
    planVsReality: planVsReality(state, today),
    year,
    compare,
    compareOn,
    cutoff: cutoffBanner(state, now),
    lockedTranches,
  }
}

/** Under ₦5,000 of left-over interest is not worth a transfer, so it is never the next move. */
function isCrumbs(r: LedgerRow): boolean {
  return r.kind === 'invest' && Boolean(r.fromFund724) && !r.payout && r.amount < 500_000
}

/** Today's date, the time and how much of the day has passed, in Lagos (UTC+1, no DST). */
export function lagosNow(now: Date): { today: IsoDate; time: string; fraction: number } {
  const lagos = new Date(now.getTime() + 60 * 60 * 1000)
  const iso = lagos.toISOString()
  const seconds = lagos.getUTCHours() * 3600 + lagos.getUTCMinutes() * 60 + lagos.getUTCSeconds()
  return { today: iso.slice(0, 10), time: iso.slice(11, 16), fraction: seconds / 86_400 }
}

const sign = (f: Flow) => (f.kind === 'income' || f.kind === 'return' ? 1 : -1)

export function planVsReality(state: State, today: IsoDate): PlanVsReality {
  const inPlan = new Set(state.pots.filter((p) => p.inPlan).map((p) => p.id))
  let planned = 0
  let takenOut = 0
  const pending: Flow[] = []
  for (const f of state.flows) {
    if (f.status === 'cancelled') continue
    // Savings waiting in Fund 724 counts from the day it arrives.
    const date = parkedFrom(f) ?? effective(f).date
    if (date > today) continue
    // The plan's amount, on the day it really happened: interest and rates never count.
    planned += sign(f) * f.amount
    if (f.status === 'planned') pending.push(f)
    else if (sign(f) < 0) takenOut += f.amount
  }
  let actual = 0
  for (const t of state.txns) {
    // Money that settles the plan counts wherever it went; your own money moving between pots never does.
    if (t.date > today || (t.moveId ? !t.settles : !inPlan.has(t.potId) && !t.settles)) continue
    if (t.type === 'deposit') actual += t.amount
    if (t.type === 'withdraw') actual -= t.amount
  }
  const gap = actual - planned
  // Less than planned is money still to put in; up to ₦10,000 extra is on track; more is ahead.
  const status = gap < -100 ? 'to put in' : gap > 1_000_000 ? 'ahead' : 'on track'
  return { planned, actual, gap, takenOut, status, pending }
}

function billView(b: BillPlan, flow: Flow | undefined, plan: Product, cutoff: string): BillView {
  const cutoffText = cutoff === '14:00' ? '2:00pm' : cutoff
  let tone: BillTone = 'green'
  let note = ''
  if (!b.ok) {
    tone = 'red'
    note = "The fund can't release enough in time"
  } else if (b.fromProduct > 0 && b.requestOn) {
    tone = 'lime'
    note = `Request ${naira(b.fromProduct)} by ${shortDate(b.requestOn)}, before ${cutoffText}`
    if (b.viaFund724 > 0) note += ` · ${naira(b.viaFund724)} waits in Fund 724`
  } else if (b.fromProduct > 0 && plan === 'fund724') {
    note = b.fromIncoming > 0 ? `${naira(b.fromProduct)} from Fund 724 (instant) · rest from money coming in` : 'Paid from Fund 724 (instant)'
  } else if (b.fromProduct > 0 && plan === 'piggyvest') {
    note = b.fromIncoming > 0 ? `${naira(b.fromProduct)} from maturing PiggyVest SafeLock · rest from money coming in` : 'Paid from maturing PiggyVest SafeLock'
  } else if (b.fromParked > 0) {
    note = 'Paid from your savings waiting in Fund 724'
  } else if (b.viaFund724 > 0) {
    note = 'Set aside in Fund 724, paid out in minutes'
  } else {
    note = 'Paid from the money coming in that day'
  }
  return { ...b, tone, note, status: flow?.status ?? 'planned' }
}

export function cutoffBanner(state: State, now: Date): CutoffBanner {
  const cal = new WorkCalendar(state.holidays)
  const { today, time } = lagosNow(now)
  const earnsFrom = cal.valueDate(today, time, state.settings.cutoff)
  return {
    earnsToday: earnsFrom === today,
    earnsFrom,
    idleDays: daysBetween(today, earnsFrom),
    why: cal.whyClosed(today),
    cutoff: state.settings.cutoff,
  }
}

/** What money sent on a non-earning day loses, per ₦1,000,000, at the MMF's rate. */
export function idleCost(state: State, idleDays: number, amount: Kobo, date: IsoDate): Kobo {
  return Math.round(dailyInterest(amount, rateOn(state.rates, 'mmf', date)) * idleDays)
}

/** The PiggyVest rate after tax: the MMF and Fund 724 must beat this. */
export function breakEvenRate(state: State, date: IsoDate): number {
  return rateOn(state.rates, 'piggyvest', date) * (1 - state.settings.piggyvestTaxPercent / 100)
}

