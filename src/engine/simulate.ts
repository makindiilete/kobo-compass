import { addDays, isQuarterEnd, toDay, fromDay, WorkCalendar } from './calendar'
import { dailyInterest, rateOn } from './rates'
import { naira, shortDate } from './format'
import type { Flow, IsoDate, Kobo, Product, State } from './types'

/**
 * Runs the plan's money events through one product, day by day, and records
 * every balance, the interest earned to date, and a dated ledger of each step.
 *
 * Same money in and out on every product; only the rules differ:
 * - mmf:       daily interest on units, paid as new units at each calendar quarter-end;
 *              each subscription is held 30 days; big bills are requested 2 working
 *              days early and stop earning from the request day.
 * - fund724:   simple daily interest, withdrawn and reinvested at each plan date
 *              (so it compounds monthly); pays out in minutes.
 * - piggyvest: each plan date, everything matured plus new money is locked again
 *              until the next plan date, at 16% less 10% tax on the interest.
 */

export type LedgerKind =
  | 'income'
  | 'return'
  | 'bill'
  | 'takeOut'
  | 'park'
  | 'invest'
  | 'divert'
  | 'request'
  | 'dividend'
  | 'maturity'
  | 'lock'

export type Place = Product | 'outside' | 'transit'

export interface LedgerRow {
  id: string
  date: IsoDate
  kind: LedgerKind
  label: string
  /** Kobo, positive = into savings, negative = out of savings. */
  amount: Kobo
  place: Place
  flowId?: string
  /** The flows this step is about. A step that covers one flow belongs to that flow's event; a step that covers several is shared. */
  covers?: string[]
  /** Set when the plan's date was a non-working day and the step moved. */
  moved?: { from: IsoDate; why: string }
  note?: string
  /** Optional plain-English math breakdown of how `amount` was arrived at (e.g. leftover + interest + SafeLock payout). */
  breakdown?: string
  /** Something you do (a reminder), not something that just happens. */
  action: boolean
  /** Total of everything you hold at the end of that day. */
  balance: Kobo
  status: 'done' | 'planned'
}

export interface BillPlan {
  flowId: string
  reason: string
  amount: Kobo
  due: IsoDate
  haveBy: IsoDate
  fromParked: Kobo
  fromIncoming: Kobo
  fromProduct: Kobo
  /** Moved into Fund 724 earlier because the MMF could not release it in time. */
  viaFund724: Kobo
  requestOn?: IsoDate
  /** False when the product cannot release enough in time. */
  ok: boolean
}

export interface PotBreakdown {
  mmf: Kobo
  fund724: Kobo
  piggyvest: Kobo
  /** Cash in Flexi, transit, or arriving on a non-working day waiting to be invested. */
  waiting: Kobo
}

export interface DaySnap {
  date: IsoDate
  balance: Kobo
  interest: Kobo
  /** Cumulative interest earned up to and including this day, by product. */
  interestByProduct: Record<Product, Kobo>
  /** Where the balance sits at the end of this day. */
  pots: PotBreakdown
}

export interface SimResult {
  product: Product
  days: DaySnap[]
  ledger: LedgerRow[]
  bills: BillPlan[]
  /** Interest earned up to and including a date (kobo). */
  interestBy(date: IsoDate): Kobo
  balanceOn(date: IsoDate): Kobo
  snapOn(date: IsoDate): DaySnap
}

/** The date and amount a flow counts with: what really happened, else the plan. */
export function effective(flow: Flow): { date: IsoDate; amount: Kobo } {
  if (flow.status === 'done' && flow.actual) {
    // Parked income still joins the plan on its planned date.
    return { date: flow.actual.parked ? flow.date : flow.actual.date, amount: flow.actual.amount }
  }
  return { date: flow.date, amount: flow.amount }
}

/** The day income that arrives early starts waiting in Fund 724, if it does. */
export function parkedFrom(flow: Flow): IsoDate | undefined {
  if (flow.status === 'done') return flow.actual?.parked ? flow.actual.date : undefined
  return flow.arrivesOn
}

const isIn = (f: Flow) => f.kind === 'income' || f.kind === 'return'

interface Tranche {
  amount: number
  valueDate: IsoDate
}
interface Park {
  id: string
  principal: number
  accrued: number
  from: IsoDate
  /** Released into the product on this date. */
  until: IsoDate
  label: string
}
interface Lock {
  principal: number
  start: IsoDate
  until: IsoDate
  rate: number
  accrued: number
  label: string
}

interface Diversion {
  investDate: IsoDate
  amount: number
  billId: string
}

interface Group {
  date: IsoDate
  flows: Flow[]
}

function groupsOf(state: State): Group[] {
  const map = new Map<IsoDate, Flow[]>()
  for (const f of state.flows) {
    if (f.status === 'cancelled' || f.lockedIn) continue
    const d = effective(f).date
    const list = map.get(d) ?? []
    list.push(f)
    map.set(d, list)
  }
  return [...map.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, flows]) => ({ date, flows }))
}

function lockedFlows(state: State): Flow[] {
  return state.flows.filter((f) => f.lockedIn && f.status !== 'cancelled')
}

export function simulationStart(state: State): IsoDate {
  let start = state.settings.start
  for (const f of state.flows) {
    if (f.status === 'cancelled') continue
    const d = effective(f).date
    if (d < start) start = d
    const parked = parkedFrom(f)
    if (parked && parked < start) start = parked
  }
  return start
}

export function simulate(state: State, product: Product, today: IsoDate): SimResult {
  let diversions: Diversion[] = []
  let result = run(state, product, today, diversions)
  // The MMF's 30-day rule can block part of a big bill. Move that much of the
  // most recent money into Fund 724 instead, and run again until it fits.
  for (let i = 0; i < 6 && product === 'mmf' && result.deficits.length > 0; i += 1) {
    for (const d of result.deficits) {
      const existing = diversions.find((x) => x.investDate === d.investDate && x.billId === d.billId)
      if (existing) existing.amount += d.amount
      else diversions.push({ ...d })
    }
    result = run(state, product, today, diversions)
  }
  return result.sim
}

interface RunOut {
  sim: SimResult
  deficits: Diversion[]
}

function run(state: State, product: Product, today: IsoDate, diversions: Diversion[]): RunOut {
  const cal = new WorkCalendar(state.holidays)
  const s = state.settings
  const rates = state.rates
  const groups = groupsOf(state)
  const start = simulationStart(state)
  const end = s.end

  const ledger: Omit<LedgerRow, 'balance'>[] = []
  const bills: BillPlan[] = []
  const deficits: Diversion[] = []
  const billShortfalls = new Map<string, { missing: number; window: IsoDate }>()
  let seq = 0
  const statusOf = (d: IsoDate, f?: Flow): 'done' | 'planned' => (f ? (f.status === 'done' ? 'done' : 'planned') : d < today ? 'done' : 'planned')
  const push = (row: Omit<LedgerRow, 'balance' | 'id' | 'status'> & { status?: 'done' | 'planned' }) => {
    seq += 1
    ledger.push({ ...row, id: `${row.date}-${seq}`, status: row.status ?? statusOf(row.date) })
  }
  const cutoffText = s.cutoff === '14:00' ? '2:00pm' : s.cutoff
  const movedInfo = (planned: IsoDate, actual: IsoDate) =>
    planned !== actual ? { from: planned, why: cal.whyClosed(planned) ?? `after ${cutoffText}` } : undefined

  // ---- positions ----
  const tranches: Tranche[] = [] // mmf units
  let mmfAccrued = 0
  let f724Principal = 0 // fund724 product (whole plan in 724)
  let f724Accrued = 0
  const parks: Park[] = [] // money waiting in Fund 724 on the MMF/PiggyVest plans
  const locks: Lock[] = [] // PiggyVest SafeLocks
  let cash = 0 // matured or released money waiting to be placed
  let maturityCash = 0 // part of cash from SafeLock maturities
  let maturityDate: IsoDate | undefined
  let divertCash = 0 // part of cash from leftover Fund 724 diversion interest
  let pendingInvest = 0 // unparked income arrived on g.date, waiting for a later working-day investDate (earns 0%)
  let transit = 0 // requested from the MMF, not yet paid out
  let interestTotal = 0
  const interestByProd: Record<Product, number> = { mmf: 0, fund724: 0, piggyvest: 0 }

  // ---- scheduled steps, by day ----
  type Step = { order: number; run: () => void }
  const agenda = new Map<IsoDate, Step[]>()
  const at = (date: IsoDate, order: number, fn: () => void) => {
    const list = agenda.get(date) ?? []
    list.push({ order, run: fn })
    agenda.set(date, list)
  }

  const productLabel: Record<Product, string> = { mmf: 'the MMF', fund724: 'Fund 724', piggyvest: 'PiggyVest' }

  /** Put money into the plan's product on a working day. */
  const place = (date: IsoDate, amount: number, label: string, flowId?: string, planned?: IsoDate, done = false, covers?: string[], breakdown?: string) => {
    if (amount <= 0) return
    if (product === 'mmf') {
      tranches.push({ amount, valueDate: date })
    } else if (product === 'fund724') {
      f724Principal += amount
    } else {
      cash += amount // locked at the plan date by the PiggyVest cycle
      return
    }
    push({
      date,
      kind: 'invest',
      label: `Send to ${productLabel[product]}`,
      amount: Math.round(amount),
      place: product,
      flowId,
      covers,
      moved: planned ? movedInfo(planned, date) : undefined,
      note: label,
      breakdown,
      action: true,
      status: done ? 'done' : 'planned',
    })
  }

  /** Take money out of the MMF, oldest units first, only if held long enough. */
  const takeFromMmf = (on: IsoDate, amount: number): number => {
    let left = amount
    const holdDays = s.mmfMinHoldDays
    for (const t of tranches) {
      if (left <= 0) break
      if (toDay(t.valueDate) + holdDays > toDay(on)) continue
      const take = Math.min(t.amount, left)
      t.amount -= take
      left -= take
    }
    for (let i = tranches.length - 1; i >= 0; i -= 1) if (tranches[i].amount <= 0.0001) tranches.splice(i, 1)
    return amount - left
  }

  // PiggyVest money already locked when the plan started: every plan has it.
  for (const f of lockedFlows(state)) {
    const eff = effective(f)
    const until = f.lockedIn!.until
    at(eff.date, 0, () => {
      locks.push({ principal: eff.amount, start: eff.date, until, rate: rateOn(rates, 'piggyvest', eff.date), accrued: 0, label: f.reason })
      push({ date: eff.date, kind: 'lock', label: `SafeLock until ${shortDate(until)}`, amount: eff.amount, place: 'piggyvest', flowId: f.id, note: f.reason, action: false, status: f.status === 'done' ? 'done' : 'planned' })
    })
  }

  // The PiggyVest cycle: each plan date, matured money + net flows are locked to the next plan date.
  const piggyCycleDates = groups.map((g) => g.date)

  groups.forEach((g, gi) => {
    const ins = g.flows.filter(isIn)
    const outs = g.flows.filter((f) => !isIn(f))
    // Money earns from its value date: a logged time after the cut-off moves it a working day.
    const investDate =
      product === 'piggyvest'
        ? g.date
        : ins.reduce((latest, f) => {
            const v = f.status === 'done' && f.actual ? cal.valueDate(f.actual.date, f.actual.time, s.cutoff) : cal.onOrAfter(g.date)
            return v > latest ? v : latest
          }, cal.onOrAfter(g.date))

    // Income arriving before it is invested waits in Fund 724 (MMF and PiggyVest plans).
    const parked = new Map<string, Park>()
    for (const f of ins) {
      const eff = effective(f)
      const arrival = parkedFrom(f)
      const time = f.status === 'done' ? f.actual?.time : undefined
      if (arrival && arrival < g.date && product !== 'fund724') {
        const from = cal.valueDate(arrival, time, s.cutoff)
        const park: Park = { id: f.id, principal: 0, accrued: 0, from, until: investDate, label: f.reason }
        parked.set(f.id, park)
        at(arrival, 1, () => {
          park.principal = eff.amount
          parks.push(park)
          push({ date: arrival, kind: 'park', status: f.status === 'done' ? 'done' : 'planned', label: `${f.reason} into Fund 724`, amount: eff.amount, place: 'fund724', flowId: f.id, note: `Until ${shortDate(investDate)}, when it joins ${productLabel[product]}`, action: true })
        })
      } else if (arrival && arrival < g.date && product === 'fund724') {
        const from = cal.valueDate(arrival, time, s.cutoff)
        at(from, 1, () => {
          f724Principal += eff.amount
          push({ date: from, kind: 'income', label: f.reason, amount: eff.amount, place: 'fund724', flowId: f.id, action: false })
        })
        parked.set(f.id, { id: f.id, principal: 0, accrued: 0, from, until: g.date, label: f.reason })
      }
    }

    const inTotal = ins.reduce((n, f) => n + effective(f).amount, 0)
    const outTotal = outs.reduce((n, f) => n + effective(f).amount, 0)
    const parkedTotal = ins.filter((f) => parked.has(f.id)).reduce((n, f) => n + effective(f).amount, 0)

    // Who pays each bill: parked money first, then money coming in that day, then the product.
    let parkLeft = product === 'fund724' ? 0 : parkedTotal
    let incomingLeft = inTotal - (product === 'fund724' ? 0 : parkedTotal)
    if (product === 'fund724') incomingLeft = inTotal - parkedTotal // parked income is already in 724
    let shortfall = 0
    for (const b of outs) {
      const amt = effective(b).amount
      const fromParked = Math.min(parkLeft, amt)
      parkLeft -= fromParked
      const fromIncoming = Math.min(incomingLeft, amt - fromParked)
      incomingLeft -= fromIncoming
      const fromProduct = amt - fromParked - fromIncoming
      shortfall += fromProduct
      const haveBy = product === 'piggyvest' ? effective(b).date : cal.onOrBefore(effective(b).date)
      const viaFund724 = diversions.filter((d) => d.billId === b.id).reduce((n, d) => n + d.amount, 0)
      bills.push({
        flowId: b.id,
        reason: b.reason,
        amount: amt,
        due: effective(b).date,
        haveBy,
        fromParked,
        fromIncoming,
        fromProduct: Math.max(0, fromProduct - viaFund724),
        viaFund724: Math.min(viaFund724, fromProduct),
        requestOn: fromProduct > 0 && product === 'mmf' ? cal.workingDaysBefore(haveBy, s.requestLeadDays) : undefined,
        ok: true,
      })
    }

    // Money in and out on the plan date itself (shown as the plan's rows).
    at(g.date, 2, () => {
      for (const f of g.flows) {
        const eff = effective(f)
        push({
          date: g.date,
          kind: f.kind,
          label: f.reason,
          amount: isIn(f) ? eff.amount : -eff.amount,
          place: 'outside',
          flowId: f.id,
          note: isIn(f) ? undefined : noteForBill(bills.find((x) => x.flowId === f.id)!, product),
          action: false,
          status: f.status === 'done' ? 'done' : 'planned',
        })
      }
      // Bills take parked money on their due date (Fund 724 pays out in minutes).
      let fromPark = paidFromPark
      for (const p of parked.values()) {
        const take = Math.min(fromPark, p.principal)
        p.principal -= take
        fromPark -= take
      }
      if (waitingInvest > 0) pendingInvest += waitingInvest
    })

    const leftover = Math.max(0, inTotal - outTotal)
    // The part of the bills paid straight from parked money (MMF and PiggyVest plans).
    const paidFromPark = product === 'fund724' ? 0 : Math.min(outTotal, parkedTotal)
    // Unparked incoming money left after same-day bills; held in pendingInvest when investDate is a later working day.
    const unparkedIn = inTotal - parkedTotal
    const paidFromIncoming = Math.min(unparkedIn, outTotal - paidFromPark)
    const waitingInvest = product !== 'piggyvest' && investDate > g.date ? Math.max(0, unparkedIn - paidFromIncoming) : 0

    if (product === 'piggyvest') {
      // Everything matured by now is paid to Flexi; relock it with the net flows.
      const next = piggyCycleDates[gi + 1] ?? addDays(end, 1)
      at(g.date, 5, () => {
        // Parked money already paid its share of the bills (step 2); the rest comes from here.
        let available = cash + (inTotal - parkedTotal) - (outTotal - paidFromPark)
        for (const p of [...parks]) {
          if (p.until === g.date) {
            available += p.principal + p.accrued
            parks.splice(parks.indexOf(p), 1)
          }
        }
        cash = 0
        if (available < -0.5) {
          for (const bp of bills) if (bp.due === g.date) bp.ok = false
          available = 0
        }
        if (available > 0) {
          locks.push({ principal: available, start: g.date, until: next, rate: rateOn(rates, 'piggyvest', g.date), accrued: 0, label: 'SafeLock' })
          push({ date: g.date, kind: 'lock', label: `Lock in a new SafeLock until ${shortDate(next)}`, amount: Math.round(available), place: 'piggyvest', covers: g.flows.map((f) => f.id), action: true })
        }
      })
      return
    }

    // MMF and Fund 724: invest what is left on the invest date (a working day).
    // On the Fund 724 plan, parked income is already in the fund.
    at(investDate, 6, () => {
      if (waitingInvest > 0) pendingInvest = Math.max(0, pendingInvest - waitingInvest)
      // (Bills bigger than the money coming in are taken from the fund on their date.)
      const baseAmount = product === 'fund724' ? Math.max(0, inTotal - parkedTotal - (outTotal - shortfall)) : leftover
      let amount = baseAmount
      let parkAccrued = 0
      for (const p of [...parks]) {
        if (parked.has(p.id) && p.until === investDate) {
          parkAccrued += p.accrued
          amount += p.accrued // what the parked money earned joins too
          parks.splice(parks.indexOf(p), 1)
        }
      }
      // A SafeLock payout waiting in Flexi (and any leftover Fund 724 diversion interest) is swept into the same send.
      const swept = cash
      const sweptMaturity = maturityCash
      const sweptDivertInt = divertCash
      const sweptFromDate = maturityDate
      amount += cash
      cash = 0
      maturityCash = 0
      divertCash = 0
      maturityDate = undefined
      const myDiversions = diversions.filter((x) => x.investDate === investDate)
      for (const d of myDiversions) {
        const actual = Math.min(d.amount, amount)
        if (actual <= 0) continue
        amount -= actual
        const bill = state.flows.find((f) => f.id === d.billId)!
        const due = effective(bill).date
        const park: Park = { id: `div-${d.billId}`, principal: actual, accrued: 0, from: investDate, until: due, label: bill.reason }
        parks.push(park)
        push({ date: investDate, kind: 'divert', label: `Put ${bill.reason} money in Fund 724`, amount: Math.round(actual), place: 'fund724', covers: [d.billId], note: `The MMF can't release it in time (30-day rule)`, action: true })
      }
      const named = leftover > 0 ? ins.map((f) => f.reason).join(' + ') : 'Interest left over in Fund 724'
      const label = sweptMaturity > 0.5 ? (leftover > 0 ? `${named} + SafeLock payout` : 'SafeLock payout') : named
      const parts: string[] = []
      if (baseAmount > 0.5) {
        const usedForBills = inTotal - (product === 'fund724' ? parkedTotal : 0) - baseAmount
        if (usedForBills > 0.5 && outs.length > 0) {
          parts.push(`${naira(baseAmount)} leftover ${named} (${naira(inTotal - (product === 'fund724' ? parkedTotal : 0))} − ${naira(usedForBills)} ${outs.map((o) => o.reason).join(' + ')})`)
        } else {
          parts.push(`${naira(baseAmount)} ${named}`)
        }
      }
      const totalF724Int = parkAccrued + sweptDivertInt
      if (totalF724Int > 0.5) parts.push(`${naira(totalF724Int)} Fund 724 interest`)
      if (sweptMaturity > 0.5) parts.push(`${naira(sweptMaturity)} SafeLock payout`)
      const breakdown = parts.length > 1 || (baseAmount > 0.5 && outs.length > 0) ? parts.join(' + ') : undefined
      const allDone = ins.length > 0 && ins.every((f) => f.status === 'done') && outs.every((f) => f.status === 'done')
      const plannedDate = ins.length === 0 && sweptFromDate ? sweptFromDate : g.date
      place(investDate, amount, label, ins[0]?.id, plannedDate, allDone, swept > 0.5 ? [] : ins.map((f) => f.id), breakdown)
    })

    // Money the product must give for bills.
    if (shortfall > 0) {
      for (const bp of bills.filter((b) => outs.some((o) => o.id === b.flowId))) {
        const need = bp.fromProduct
        if (need <= 0 && bp.viaFund724 <= 0) continue
        if (product === 'mmf' && need > 0) {
          const req = bp.requestOn!
          at(req, 3, () => {
            const got = takeFromMmf(req, need)
            transit += got
            if (got + 0.5 < need) {
              billShortfalls.set(bp.flowId, { missing: need - got, window: addDays(req, -s.mmfMinHoldDays) })
            }
            if (got > 0.5) {
              push({ date: req, kind: 'request', label: `Request ${bp.reason} money from the MMF`, amount: -Math.round(got), place: 'transit', covers: [bp.flowId], note: `Before ${cutoffText} · stops earning today · lands by ${shortDate(bp.haveBy)}`, action: true })
            }
          })
        } else if (product === 'fund724' && need > 0) {
          at(bp.haveBy, 3, () => {
            const take = Math.min(need, f724Principal + f724Accrued)
            const fromAcc = Math.min(f724Accrued, take)
            f724Accrued -= fromAcc
            f724Principal -= take - fromAcc
            transit += take
            if (take + 0.5 < need) bp.ok = false
          })
        }
        // Pay the bill on its due date from transit and Fund 724 overflow.
        at(bp.due, 4, () => {
          const short = billShortfalls.get(bp.flowId)
          if (short) {
            let missing = short.missing
            const round = s.overflowRoundTo
            // Divert only from planned, future deposits arriving on or before haveBy (incl. between req and haveBy) — never rewrite a done or past deposit.
            const candidates = ledger
              .filter((r) => r.kind === 'invest' && r.status === 'planned' && r.date >= today && r.date > short.window && r.date <= bp.haveBy && r.amount > 0)
              .sort((a, b) => (a.date < b.date ? 1 : -1))
            let added = false
            for (const c of candidates) {
              if (missing <= 0.5) break
              const want = Math.ceil(missing / round) * round
              const take = Math.min(want, c.amount)
              if (take <= 0) continue
              deficits.push({ investDate: c.date, amount: take, billId: bp.flowId })
              missing -= take
              added = true
            }
            if (!added) bp.ok = false
          }
          transit = Math.max(0, transit - bp.fromProduct)
          if (bp.viaFund724 > 0) {
            let parkTotal = 0
            for (let i = parks.length - 1; i >= 0; i -= 1) {
              if (parks[i].id === `div-${bp.flowId}`) {
                parkTotal += parks[i].principal + parks[i].accrued
                parks.splice(i, 1)
              }
            }
            if (parkTotal + 0.5 < bp.viaFund724) bp.ok = false
            const extra = Math.max(0, parkTotal - bp.viaFund724)
            cash += extra
            divertCash += extra
          }
        })
      }
    }
  })

  // PiggyVest SafeLocks pay out at maturity; on the MMF and Fund 724 plans the
  // money is placed on the next working day.
  const handledMaturity = new Set<string>()

  const planDates = new Set(groups.map((g) => g.date))

  // ---- the day loop ----
  const days: DaySnap[] = []
  const lastDay = toDay(end)
  for (let n = toDay(start); n <= lastDay; n += 1) {
    const d = fromDay(n)

    // maturities first (they pay out before the day's steps)
    for (const l of [...locks]) {
      if (l.until === d) {
        const interest = l.accrued
        const payout = l.principal + interest
        locks.splice(locks.indexOf(l), 1)
        cash += payout
        maturityCash += payout
        maturityDate = d
        if (l.label !== 'SafeLock') {
          push({ date: d, kind: 'maturity', label: 'PiggyVest SafeLock pays out to Flexi', amount: Math.round(payout), place: 'outside', note: `${l.label} + interest after ${s.piggyvestTaxPercent}% tax`, action: false })
          if (product !== 'piggyvest') {
            const key = `${d}`
            if (!handledMaturity.has(key)) {
              handledMaturity.add(key)
              const placeOn = cal.onOrAfter(d)
              // joins the next investment on that working day (order 6), or is placed alone
              if (!(agenda.get(placeOn) ?? []).some((st) => st.order === 6)) {
                at(placeOn, 6, () => {
                  const amt = cash
                  cash = 0
                  maturityCash = 0
                  divertCash = 0
                  maturityDate = undefined
                  if (product === 'mmf') place(placeOn, amt, 'SafeLock payout', undefined, d)
                  else {
                    f724Principal += amt
                  }
                })
              }
            }
          }
        }
      }
    }

    // Fund 724 plan: withdraw and reinvest at each plan date, so interest compounds monthly
    if (product === 'fund724' && planDates.has(d)) {
      f724Principal += f724Accrued
      f724Accrued = 0
    }

    const steps = (agenda.get(d) ?? []).sort((a, b) => a.order - b.order)
    for (const st of steps) st.run()

    // daily interest
    let today$ = 0
    if (product === 'mmf') {
      const earning = tranches.reduce((sum, t) => (t.valueDate <= d ? sum + t.amount : sum), 0)
      const i = dailyInterest(earning, rateOn(rates, 'mmf', d))
      mmfAccrued += i
      interestByProd.mmf += i
      today$ += i
    }
    if (product === 'fund724') {
      const i = dailyInterest(f724Principal, rateOn(rates, 'fund724', d))
      f724Accrued += i
      interestByProd.fund724 += i
      today$ += i
    }
    for (const p of parks) {
      if (p.from <= d && p.principal > 0) {
        const i = dailyInterest(p.principal, rateOn(rates, 'fund724', d))
        p.accrued += i
        interestByProd.fund724 += i
        today$ += i
      }
    }
    for (const l of locks) {
      if (l.start <= d && d < l.until) {
        const i = dailyInterest(l.principal, l.rate) * (1 - s.piggyvestTaxPercent / 100)
        l.accrued += i
        interestByProd.piggyvest += i
        today$ += i
      }
    }
    interestTotal += today$

    // quarter-end dividend, reinvested as units the next day
    if (product === 'mmf' && isQuarterEnd(d) && mmfAccrued > 0) {
      tranches.push({ amount: mmfAccrued, valueDate: addDays(d, 1) })
      push({ date: d, kind: 'dividend', label: 'MMF dividend, reinvested as units', amount: Math.round(mmfAccrued), place: 'mmf', action: false })
      mmfAccrued = 0
    }

    const mmfBal = tranches.reduce((sum, t) => sum + t.amount, 0) + mmfAccrued
    const f724Bal = f724Principal + f724Accrued + parks.reduce((sum, p) => sum + p.principal + p.accrued, 0)
    const pvBal = locks.reduce((sum, l) => sum + l.principal + l.accrued, 0)
    const waitingBal = cash + transit + pendingInvest
    const balance = mmfBal + f724Bal + pvBal + waitingBal
    days.push({
      date: d,
      balance: Math.round(balance),
      interest: Math.round(interestTotal),
      interestByProduct: {
        mmf: Math.round(interestByProd.mmf),
        fund724: Math.round(interestByProd.fund724),
        piggyvest: Math.round(interestByProd.piggyvest),
      },
      pots: {
        mmf: Math.round(mmfBal),
        fund724: Math.round(f724Bal),
        piggyvest: Math.round(pvBal),
        waiting: Math.round(waitingBal),
      },
    })
  }

  const byDate = new Map(days.map((x) => [x.date, x]))
  const firstDay = days[0]
  const lastSnap = days[days.length - 1]
  const zeroSnap: DaySnap = {
    date: firstDay.date,
    balance: 0,
    interest: 0,
    interestByProduct: { mmf: 0, fund724: 0, piggyvest: 0 },
    pots: { mmf: 0, fund724: 0, piggyvest: 0, waiting: 0 },
  }
  const snapOn = (date: IsoDate): DaySnap => byDate.get(date) ?? (date < firstDay.date ? zeroSnap : lastSnap)

  const billsById = new Map(bills.map((b) => [b.flowId, b]))
  const rows: LedgerRow[] = ledger
    .map((r) => {
      const b = r.kind === 'bill' && r.flowId ? billsById.get(r.flowId) : undefined
      return { ...r, note: b ? noteForBill(b, product) : r.note, balance: snapOn(r.date).balance }
    })
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1))

  return {
    sim: {
      product,
      days,
      ledger: rows,
      bills,
      interestBy: (date) => snapOn(date).interest,
      balanceOn: (date) => snapOn(date).balance,
      snapOn,
    },
    deficits,
  }
}

function noteForBill(b: BillPlan, product: Product): string {
  if (!b) return ''
  if (!b.ok) return "The fund can't release enough in time"
  const parts: string[] = []
  if (b.fromParked > 0) parts.push('paid from your savings waiting in Fund 724')
  if (b.fromIncoming > 0) parts.push('paid from the money coming in that day')
  if (b.viaFund724 > 0) parts.push('part waits in Fund 724')
  if (b.fromProduct > 0) {
    if (product === 'mmf' && b.requestOn) parts.push(`request from the MMF by ${shortDate(b.requestOn)}`)
    else if (product === 'fund724') parts.push('paid from Fund 724')
    else if (product === 'piggyvest') parts.push('paid from maturing SafeLock')
  }
  return parts.join(' · ')
}
