import { addDays, monthEnds } from './calendar'
import { monthLabel, naira, shortDate } from './format'
import { effective, parkedFrom, simulationStart, type BillPlan, type LedgerRow, type PotBreakdown, type SimResult } from './simulate'
import type { Flow, IsoDate, Kobo, Product, State } from './types'

/**
 * Groups the plan into calendar-month statements where every month satisfies:
 *   Opening + Money in − Money out + Interest = Closing
 * and separates your editable Budget (cash in/out) from How Your Money Moves
 * (splits, transfers, dividends, maturities, and shortfall warnings).
 */

export interface BudgetItem {
  flow: Flow
  /** The day this item hits your balance (park arrival date for early savings, else effective date). */
  date: IsoDate
  /** Positive for money in, negative for bills/takeOuts. */
  amount: Kobo
  /** Helpful context (e.g. after 2pm, parked until Jan, how a bill is funded). */
  note?: string
}

export interface MoveSplit {
  pot: Product | 'waiting'
  label: string
  amount: Kobo
}

export interface MonthMove {
  id: string
  date: IsoDate
  title: string
  splits?: MoveSplit[]
  /** Set for internal accounting events (dividends, SafeLock maturities) that add ₦0 new cash. */
  internal?: string
  note?: string
  warning?: string
  status: 'done' | 'todo' | 'auto' | 'short'
}

export interface InterestLine {
  pot: Product
  label: string
  amount: Kobo
}

export interface EndPotLine {
  pot: Product | 'waiting'
  label: string
  amount: Kobo
}

export interface MonthStatement {
  /** YYYY-MM */
  month: string
  /** e.g. "Dec 2026" */
  label: string
  /** First and last day of the month (ISO). */
  from: IsoDate
  to: IsoDate
  opening: Kobo
  totalIn: Kobo
  totalOut: Kobo
  totalInterest: Kobo
  closing: Kobo
  /** True when Opening + In − Out + Interest matches Closing (within rounding tolerance). */
  exactMatch: boolean
  /** True when a bill in this month cannot be covered in time. */
  hasShortfall: boolean
  todoCount: number
  budget: BudgetItem[]
  moves: MonthMove[]
  interest: InterestLine[]
  endPots: EndPotLine[]
}

const isIn = (f: Flow) => f.kind === 'income' || f.kind === 'return'

const PRODUCT_LABEL: Record<Product, string> = {
  mmf: 'GT MMF',
  fund724: 'Fund 724',
  piggyvest: 'PiggyVest',
}

/** The date a flow belongs to in the monthly statement (matches when it enters/leaves total balance). */
export function flowStatementDate(f: Flow): IsoDate {
  if (f.status === 'cancelled') return f.arrivesOn ?? f.date
  return parkedFrom(f) ?? effective(f).date
}

function budgetNote(f: Flow, sim: SimResult, billsById: Map<string, BillPlan>): string | undefined {
  if (f.status === 'cancelled') {
    return f.cancelReason ? `Cancelled: ${f.cancelReason}` : 'Excluded from all totals · restore anytime'
  }
  if (f.lockedIn) return `SafeLock until ${shortDate(f.lockedIn.until)}`
  const parked = parkedFrom(f)
  if (parked && parked < effective(f).date) {
    return `Arrives early → waits in Fund 724 until ${shortDate(effective(f).date)}`
  }
  const bill = billsById.get(f.id)
  if (bill) {
    if (!bill.ok) return "Shortfall: the fund can't release enough in time"
    if (bill.fromParked > 0 && bill.fromProduct === 0 && bill.viaFund724 === 0) return 'Paid from savings waiting in Fund 724 (instant)'
    if (bill.viaFund724 > 0 && bill.fromProduct === 0) return 'Paid from money set aside in Fund 724 (instant)'
    if (bill.fromProduct > 0 && bill.requestOn) {
      const base = `Request ${naira(bill.fromProduct)} from MMF by ${shortDate(bill.requestOn)}`
      return bill.viaFund724 > 0 ? `${base} · ${naira(bill.viaFund724)} waits in Fund 724` : base
    }
    if (bill.fromProduct > 0 && sim.product === 'fund724') return 'Paid from Fund 724 (instant)'
    if (bill.fromProduct > 0 && sim.product === 'piggyvest') return 'Paid from maturing PiggyVest SafeLock'
    if (bill.fromIncoming > 0) return 'Paid from money coming in that day'
  }
  const invest = sim.ledger.find((r) => r.kind === 'invest' && (r.covers?.includes(f.id) || r.flowId === f.id))
  if (invest?.moved) {
    return `${invest.moved.why} → starts earning ${shortDate(invest.date)}`
  }
  return undefined
}

function buildMovesForMonth(
  month: string,
  state: State,
  sim: SimResult,
  billsById: Map<string, BillPlan>,
): MonthMove[] {
  const flowsById = new Map(state.flows.map((f) => [f.id, f]))
  const rows = sim.ledger.filter((r) => r.date.slice(0, 7) === month)
  const moves: MonthMove[] = []
  const consumed = new Set<string>()

  // Index diverts and invest dates so same-day invest + divert become ONE clear split card (never duplicated).
  const investDates = new Set(rows.filter((r) => r.kind === 'invest').map((r) => r.date))
  const divertsByDate = new Map<IsoDate, LedgerRow[]>()
  for (const r of rows) {
    if (r.kind === 'divert') {
      const list = divertsByDate.get(r.date) ?? []
      list.push(r)
      divertsByDate.set(r.date, list)
    }
  }

  for (const r of rows) {
    if (consumed.has(r.id)) continue

    if (r.kind === 'invest') {
      const diverts = divertsByDate.get(r.date) ?? []
      for (const d of diverts) consumed.add(d.id)
      const dest: Product = r.place === 'fund724' ? 'fund724' : 'mmf'
      const destLabel = PRODUCT_LABEL[dest]
      if (diverts.length > 0) {
        const divertedTotal = diverts.reduce((n, d) => n + d.amount, 0)
        const total = r.amount + divertedTotal
        const billNotes = diverts.map((d) => {
          const billId = d.covers?.[0]
          const bill = billId ? billsById.get(billId) : undefined
          return bill ? `${naira(d.amount)} → Fund 724 for ${bill.reason} (${shortDate(bill.due)})` : `${naira(d.amount)} → Fund 724`
        })
        const splits: MoveSplit[] = []
        if (r.amount > 0) splits.push({ pot: dest, label: destLabel, amount: r.amount })
        splits.push({ pot: 'fund724', label: 'Fund 724', amount: divertedTotal })
        moves.push({
          id: r.id,
          date: r.date,
          title: `Split ${r.note ?? 'deposit'} (${naira(total)})`,
          splits,
          note: `${billNotes.join(' · ')} (MMF 30-day rule blocks early withdrawal)`,
          status: r.status === 'done' && diverts.every((d) => d.status === 'done') ? 'done' : 'todo',
        })
      } else {
        const movedNote = r.moved ? `Moved from ${shortDate(r.moved.from)} (${r.moved.why})` : undefined
        const note = [r.breakdown, movedNote].filter(Boolean).join(' · ') || undefined
        const title = r.note ? `Send ${r.note} to ${destLabel}` : r.label
        moves.push({
          id: r.id,
          date: r.date,
          title,
          splits: [{ pot: dest, label: destLabel, amount: r.amount }],
          note,
          status: r.status === 'done' ? 'done' : 'todo',
        })
      }
      continue
    }

    if (r.kind === 'divert') {
      // If an invest row exists on the same date, the invest branch renders both together as one split move.
      if (investDates.has(r.date)) continue
      // A divert on a date where 100% of the deposit was diverted (so no invest row was pushed).
      const sameDay = divertsByDate.get(r.date) ?? [r]
      for (const d of sameDay) consumed.add(d.id)
      const total = sameDay.reduce((n, d) => n + d.amount, 0)
      const billNames = sameDay.map((d) => {
        const b = d.covers?.[0] ? billsById.get(d.covers[0]) : undefined
        return b ? `${b.reason} (${shortDate(b.due)})` : d.label
      })
      moves.push({
        id: r.id,
        date: r.date,
        title: `Put ${naira(total)} in Fund 724 instead of GT MMF`,
        splits: [{ pot: 'fund724', label: 'Fund 724', amount: total }],
        note: `Held for ${billNames.join(', ')} (MMF 30-day rule blocks early withdrawal)`,
        status: sameDay.every((d) => d.status === 'done') ? 'done' : 'todo',
      })
      continue
    }

    if (r.kind === 'park') {
      const flow = r.flowId ? flowsById.get(r.flowId) : undefined
      const paidBills = flow ? sim.bills.filter((b) => b.fromParked > 0 && b.due === effective(flow).date) : []
      const coverNote = paidBills.length > 0 ? `Covers ${paidBills.map((b) => `${b.reason} (${naira(b.fromParked)})`).join(', ')} on ${shortDate(paidBills[0].due)}` : r.note
      moves.push({
        id: r.id,
        date: r.date,
        title: `Park ${flow?.reason ?? 'savings'} in Fund 724`,
        splits: [{ pot: 'fund724', label: 'Fund 724', amount: r.amount }],
        note: coverNote,
        status: r.status === 'done' ? 'done' : 'todo',
      })
      continue
    }

    if (r.kind === 'request') {
      moves.push({
        id: r.id,
        date: r.date,
        title: r.label,
        splits: [{ pot: 'mmf', label: 'Out of GT MMF', amount: Math.abs(r.amount) }],
        note: r.note,
        status: r.status === 'done' ? 'done' : 'todo',
      })
      continue
    }

    if (r.kind === 'lock') {
      moves.push({
        id: r.id,
        date: r.date,
        title: r.label,
        splits: [{ pot: 'piggyvest', label: 'PiggyVest SafeLock', amount: r.amount }],
        note: r.note ?? 'Lock matured money + net flows in PiggyVest by hand',
        status: r.status === 'done' ? 'done' : 'todo',
      })
      continue
    }

    if (r.kind === 'dividend') {
      moves.push({
        id: r.id,
        date: r.date,
        title: 'Quarterly MMF dividend turns into units',
        internal: `${naira(r.amount)} · already in Interest above`,
        note: 'Converts accrued MMF interest into units — adds ₦0 new cash',
        status: 'auto',
      })
      continue
    }

    if (r.kind === 'maturity') {
      moves.push({
        id: r.id,
        date: r.date,
        title: 'PiggyVest SafeLock matures to Flexi',
        internal: `${naira(r.amount)} · already in Opening balance`,
        note: `${r.note ?? 'Matured SafeLock'} — internal move, adds ₦0 new cash`,
        status: 'auto',
      })
      continue
    }
  }

  // Add Fund 724 instant bill payouts & shortfall alerts for bills due this month.
  for (const b of sim.bills) {
    if (b.due.slice(0, 7) !== month) continue
    const flow = flowsById.get(b.flowId)
    if (!b.ok) {
      moves.push({
        id: `short-${b.flowId}`,
        date: b.due,
        title: `${b.reason} (${naira(b.amount)}) — shortfall`,
        warning: `The fund can't release enough in time for ${shortDate(b.due)}. Restore/add funds before ${shortDate(b.haveBy)} or move the bill.`,
        status: 'short',
      })
      continue
    }
    const from724 = b.fromParked + b.viaFund724
    if (from724 > 0) {
      moves.push({
        id: `pay724-${b.flowId}`,
        date: b.due,
        title: `Pay ${b.reason} from Fund 724`,
        splits: [{ pot: 'fund724', label: 'Out of Fund 724', amount: from724 }],
        note: 'Instant payout from money waiting in Fund 724',
        status: flow?.status === 'done' ? 'done' : 'todo',
      })
    } else if (b.fromProduct > 0 && sim.product === 'fund724') {
      moves.push({
        id: `pay724prod-${b.flowId}`,
        date: b.due,
        title: `Pay ${b.reason} from Fund 724`,
        splits: [{ pot: 'fund724', label: 'Out of Fund 724', amount: b.fromProduct }],
        note: 'Instant payout from Fund 724',
        status: flow?.status === 'done' ? 'done' : 'todo',
      })
    }
  }

  // If a budget saving arrives at month-end on a non-working day / after cut-off and invests next month
  // (e.g. Sun 31 Jan → Mon 1 Feb), explain why it sits in "Waiting / in transit" on this month's right panel.
  for (const f of state.flows) {
    if (f.status === 'cancelled' || !isIn(f) || f.lockedIn) continue
    const bDate = flowStatementDate(f)
    if (bDate.slice(0, 7) !== month) continue
    const invest = sim.ledger.find((r) => r.kind === 'invest' && (r.covers?.includes(f.id) || r.flowId === f.id))
    if (invest && invest.date.slice(0, 7) > month && !parkedFrom(f)) {
      const destLabel = PRODUCT_LABEL[invest.place === 'fund724' ? 'fund724' : 'mmf']
      moves.push({
        id: `carry-${f.id}`,
        date: bDate,
        title: `Hold ${f.reason} for ${shortDate(invest.date)}`,
        splits: [{ pot: 'waiting', label: 'Waiting / in transit', amount: invest.amount }],
        note: `${invest.moved?.why ?? 'Next working day'} · sends to ${destLabel} on ${shortDate(invest.date)} (see ${monthLabel(invest.date)})`,
        status: 'auto',
      })
    }
  }

  return moves.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

function interestLines(prev: Record<Product, Kobo>, cur: Record<Product, Kobo>, taxPercent: number): InterestLine[] {
  const out: InterestLine[] = []
  const mmf = cur.mmf - prev.mmf
  const f724 = cur.fund724 - prev.fund724
  const pv = cur.piggyvest - prev.piggyvest
  if (mmf > 0) out.push({ pot: 'mmf', label: 'GT MMF', amount: mmf })
  if (f724 > 0) out.push({ pot: 'fund724', label: 'Fund 724', amount: f724 })
  if (pv > 0) out.push({ pot: 'piggyvest', label: `PiggyVest (after ${taxPercent}% tax)`, amount: pv })
  return out
}

function endPotLines(pots: PotBreakdown): EndPotLine[] {
  const out: EndPotLine[] = []
  if (pots.mmf > 0) out.push({ pot: 'mmf', label: 'GT MMF', amount: pots.mmf })
  if (pots.fund724 > 0) out.push({ pot: 'fund724', label: 'Fund 724', amount: pots.fund724 })
  if (pots.piggyvest > 0) out.push({ pot: 'piggyvest', label: 'PiggyVest SafeLock', amount: pots.piggyvest })
  if (pots.waiting > 0) out.push({ pot: 'waiting', label: 'Waiting / in transit', amount: pots.waiting })
  return out
}

/**
 * Produces one statement card per month from the simulation's first month through settings.end.
 */
export function monthlyStatements(state: State, sim: SimResult): MonthStatement[] {
  const start = simulationStart(state)
  const end = state.settings.end
  const ends = monthEnds(start, end)
  const billsById = new Map(sim.bills.map((b) => [b.flowId, b]))

  const budgetByMonth = new Map<string, BudgetItem[]>()
  for (const f of state.flows) {
    const date = flowStatementDate(f)
    const month = date.slice(0, 7)
    const eff = f.status === 'cancelled' ? f.amount : effective(f).amount
    const item: BudgetItem = {
      flow: f,
      date,
      amount: isIn(f) ? eff : -eff,
      note: budgetNote(f, sim, billsById),
    }
    const list = budgetByMonth.get(month) ?? []
    list.push(item)
    budgetByMonth.set(month, list)
  }
  for (const list of budgetByMonth.values()) {
    list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  }

  const out: MonthStatement[] = []
  for (const monthEndDate of ends) {
    const month = monthEndDate.slice(0, 7)
    const firstOfMonth: IsoDate = `${month}-01`
    const cappedEnd: IsoDate = monthEndDate > end ? end : monthEndDate
    const prevDay = addDays(firstOfMonth, -1)

    const prevSnap = sim.snapOn(prevDay)
    const curSnap = sim.snapOn(cappedEnd)

    const opening = prevSnap.balance
    const closing = curSnap.balance
    const totalInterest = curSnap.interest - prevSnap.interest

    const budget = budgetByMonth.get(month) ?? []
    const totalIn = budget.filter((b) => b.flow.status !== 'cancelled' && b.amount > 0).reduce((s, b) => s + b.amount, 0)
    const totalOut = budget.filter((b) => b.flow.status !== 'cancelled' && b.amount < 0).reduce((s, b) => s + Math.abs(b.amount), 0)

    const moves = buildMovesForMonth(month, state, sim, billsById)
    const hasShortfall = moves.some((m) => m.status === 'short')
    const todoCount = moves.filter((m) => m.status === 'todo').length

    const expectedClosing = opening + totalIn - totalOut + totalInterest
    const exactMatch = Math.abs(expectedClosing - closing) <= 200

    out.push({
      month,
      label: monthLabel(firstOfMonth),
      from: firstOfMonth,
      to: cappedEnd,
      opening,
      totalIn,
      totalOut,
      totalInterest,
      closing,
      exactMatch,
      hasShortfall,
      todoCount,
      budget,
      moves,
      interest: interestLines(prevSnap.interestByProduct, curSnap.interestByProduct, state.settings.piggyvestTaxPercent),
      endPots: endPotLines(curSnap.pots),
    })
  }
  return out
}
