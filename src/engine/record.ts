import { addDays, daysBetween, WorkCalendar } from './calendar'
import { derive, lagosNow, type Derived } from './derive'
import { longDate, naira, shortDate } from './format'
import { matchTolerance, PAYOUT_TOLERANCE, valuePot } from './pots'
import type { LedgerRow } from './simulate'
import type { Flow, IsoDate, Kobo, Pot, PotTxn, Product, State } from './types'

/**
 * Recording what really happened, in the three ways it can happen:
 * - paid:  new money came in, and went to one or more places (the total goes up);
 * - moved: your own money went from one pot to another (the total can't go up);
 * - bill:  money left for good (the total goes down);
 * plus a check of one pot against the balance its provider shows.
 *
 * One answer is one change: it is logged and undone as a whole. Pure, like the rest of the engine.
 */

export interface PaidPart {
  potId: string
  amount: Kobo
  /** PiggyVest: when the new lock matures. */
  lockUntil?: IsoDate
  /** Fund 724: the bill this money is waiting to pay. */
  forBill?: string
}

interface When {
  date: IsoDate
  time?: string
  note?: string
}

export interface PaidEntry extends When {
  type: 'paid'
  /** The pay you planned (or already logged, to add more of it). Without one, `name` joins the plan as new money. */
  flowId?: string
  name?: string
  parts: PaidPart[]
}
export interface MovedEntry extends When {
  type: 'moved'
  from: string
  /** The same PiggyVest pot when a matured lock is locked again. */
  to: string
  amount: Kobo
  lockUntil?: IsoDate
}
export interface BillEntry extends When {
  type: 'bill'
  potId: string
  flowId?: string
  name?: string
  amount: Kobo
}
export interface CheckEntry extends When {
  type: 'check'
  potId: string
  /** What the provider's app shows for the whole pot. */
  balance: Kobo
}
export type Entry = PaidEntry | MovedEntry | BillEntry | CheckEntry

/** Where the form starts when it is opened from a move in the plan. */
export type Start = Omit<PaidEntry, 'date'> | Omit<MovedEntry, 'date'> | Omit<BillEntry, 'date'>

export const isMoneyIn = (f: Flow) => f.kind === 'income' || f.kind === 'return'
const sum = (list: { amount: Kobo }[]) => list.reduce((n, x) => n + x.amount, 0)
const potOf = (state: State, id: string) => state.pots.find((p) => p.id === id)

/** The open pot for a product: the one your plan counts, if there is a choice. */
export function potFor(state: State, product: Product): Pot | undefined {
  const open = state.pots.filter((p) => !p.closed && p.product === product)
  return open.find((p) => p.inPlan) ?? open[0]
}

// ---- recording ----

/** Applies one answer to the state. `makeId` keeps this pure (the store passes its own). */
export function record(state: State, entry: Entry, makeId: (prefix: string) => string): State {
  const { date, time } = entry
  const note = entry.note?.trim() || undefined
  switch (entry.type) {
    case 'paid': {
      const own = entry.flowId ? undefined : newFlow(makeId('f'), 'income', sum(entry.parts), entry, 'Extra money in')
      const settles = entry.flowId ?? own!.id
      const txns = entry.parts.map<PotTxn>((p) => ({ id: makeId('t'), potId: p.potId, type: 'deposit', date, time, amount: p.amount, settles, note, lockUntil: p.lockUntil, forBill: p.forBill }))
      return add(own ? { ...state, flows: [...state.flows, own] } : state, txns, settles)
    }
    case 'moved': {
      const moveId = makeId('m')
      const side = { date, time, amount: entry.amount, moveId, note: note ?? `Moved from ${potOf(state, entry.from)?.name} to ${potOf(state, entry.to)?.name}` }
      return add(state, [
        { id: makeId('t'), potId: entry.from, type: 'withdraw', ...side },
        { id: makeId('t'), potId: entry.to, type: 'deposit', ...side, lockUntil: entry.lockUntil },
      ])
    }
    case 'bill': {
      const own = entry.flowId ? undefined : newFlow(makeId('f'), 'bill', entry.amount, entry, 'Extra money out')
      const settles = entry.flowId ?? own!.id
      return add(own ? { ...state, flows: [...state.flows, own] } : state, [{ id: makeId('t'), potId: entry.potId, type: 'withdraw', date, time, amount: entry.amount, settles, note }], settles)
    }
    case 'check': {
      const match = matchOn(state, entry.potId, entry.balance, date)
      if (!match.ok) return state
      const postedTo = addDays(date, -1)
      const waiting = new Set(match.notShowing.map((t) => t.id))
      const mine = state.txns.filter((t) => t.potId === entry.potId && t.type !== 'statement')
      const check: PotTxn = {
        id: makeId('t'),
        potId: entry.potId,
        type: 'statement',
        date,
        time,
        amount: entry.balance,
        balance: match.posted,
        postedTo,
        seen: mine.filter((t) => t.date > postedTo && !waiting.has(t.id)).map((t) => t.id),
        missing: mine.filter((t) => t.date <= postedTo && waiting.has(t.id)).map((t) => t.id),
        note,
      }
      const shown = new Set(recent(mine, date).filter((t) => t.type === 'deposit' && !waiting.has(t.id)).map((t) => t.id))
      return { ...state, txns: [...state.txns.map((t) => (shown.has(t.id) ? { ...t, landed: true } : t)), check] }
    }
  }
}

function newFlow(id: string, kind: 'income' | 'bill', amount: Kobo, entry: PaidEntry | BillEntry, fallback: string): Flow {
  return { id, kind, amount, date: entry.date, reason: entry.name?.trim() || fallback, status: 'planned' }
}

function add(state: State, txns: PotTxn[], settles?: string): State {
  const all = [...state.txns, ...txns]
  return { ...state, txns: all, flows: settles ? resettle(state.flows, state.pots, state.txns, all, settles) : state.flows }
}

/**
 * Works a planned flow's "what really happened" out again after its transactions change.
 * Every transaction that settles it counts; with none left, it goes back to planned.
 */
export function resettle(flows: Flow[], pots: Pot[], before: PotTxn[], after: PotTxn[], flowId: string): Flow[] {
  const settling = (txns: PotTxn[]) => txns.filter((t) => t.settles === flowId && t.type !== 'statement')
  const was = settling(before)
  const now = settling(after)
  return flows.map((f) => {
    if (f.id !== flowId) return f
    if (now.length === 0) return { ...f, status: 'planned', actual: undefined }
    // Money recorded on the flow that never went through a pot (spent before it was saved) stays counted.
    const outside = f.status === 'done' && f.actual && was.length > 0 ? f.actual.amount - sum(was) : 0
    const main = now.reduce((a, b) => (b.amount > a.amount ? b : a))
    // Savings that arrive early and go into Fund 724 wait there for the plan date.
    const waits = now.every((t) => !t.forBill && pots.find((p) => p.id === t.potId)?.product === 'fund724')
    const parked = Boolean(f.arrivesOn) && waits && main.date < f.date
    return { ...f, status: 'done', actual: { date: main.date, time: main.time, amount: sum(now) + outside, parked: parked || undefined } }
  })
}

/** One line for the change log. */
export function summarise(state: State, entry: Entry): string {
  const name = (id: string) => potOf(state, id)?.name ?? 'a pot'
  const flow = (id?: string, fallback?: string) => state.flows.find((f) => f.id === id)?.reason ?? fallback?.trim()
  switch (entry.type) {
    case 'paid':
      return `Got paid ${naira(sum(entry.parts))} (${flow(entry.flowId, entry.name) ?? 'extra money'}): ${entry.parts.map((p) => `${naira(p.amount)} to ${name(p.potId)}`).join(', ')}`
    case 'moved':
      return entry.from === entry.to ? `Locked ${naira(entry.amount)} again in ${name(entry.to)}` : `Moved ${naira(entry.amount)} from ${name(entry.from)} to ${name(entry.to)}`
    case 'bill':
      return `Paid ${flow(entry.flowId, entry.name) ?? 'a bill'}, ${naira(entry.amount)}, from ${name(entry.potId)}`
    case 'check':
      return `Checked ${name(entry.potId)}: ${naira(entry.balance)} matches`
  }
}

// ---- before saving ----

export interface Preview {
  /** Everything that is yours, before and after this is saved. */
  before: Kobo
  after: Kobo
  /** Why it can't be saved. */
  error?: string
  /** A question to answer first: this looks like something else. */
  ask?: { kind: 'payout' | 'twice'; text: string; move?: { from: string; amount: Kobo } }
  /** What will happen, in plain words. */
  notes: string[]
  warning?: string
}

export function preview(state: State, entry: Exclude<Entry, CheckEntry>, now: Date): Preview {
  const d = derive(state, now)
  let n = 0
  const next = record(state, entry, (p) => `${p}-preview-${(n += 1)}`)
  const after = derive(next, now)
  const added = next.txns.slice(state.txns.length)
  return {
    before: d.total.value,
    after: after.total.value,
    error: problemWith(d, entry),
    ask: looksLikeSomethingElse(state, d, entry, added),
    notes: notesFor(state, entry, after.total.value - d.total.value),
    warning: holdWarning(d, entry),
  }
}

function problemWith(d: Derived, entry: Exclude<Entry, CheckEntry>): string | undefined {
  if (entry.type === 'paid') return undefined
  const from = entry.type === 'moved' ? entry.from : entry.potId
  const view = d.pots.find((p) => p.pot.id === from)
  if (!view) return 'Choose where the money came from'
  if (entry.type === 'moved' && entry.from === entry.to && view.pot.product !== 'piggyvest') return 'Choose two different pots'
  if (view.pot.product === 'piggyvest') {
    const free = view.matured?.amount ?? 0
    if (entry.amount <= free * (1 + PAYOUT_TOLERANCE)) return undefined
    const nextLock = view.holdings.filter((h) => h.until && h.until > d.today).sort((a, b) => (a.until! < b.until! ? -1 : 1))[0]
    const rest = nextLock ? ` The ${free > 0 ? 'rest' : 'money there'} is locked until ${shortDate(nextLock.until!)}.` : ''
    return `${view.pot.name} has ${naira(free)} ready to move.${rest}`
  }
  return entry.amount > view.value + 100_000 ? `${view.pot.name} only has ${naira(view.value)}.` : undefined
}

function looksLikeSomethingElse(state: State, d: Derived, entry: Exclude<Entry, CheckEntry>, added: PotTxn[]): Preview['ask'] {
  if (entry.type === 'paid') {
    const amounts = [sum(entry.parts), ...entry.parts.map((p) => p.amount)]
    for (const v of d.pots) {
      const ready = v.matured
      const near = ready && amounts.find((a) => Math.abs(a - ready.amount) <= ready.amount * 0.05)
      if (ready && near) {
        return {
          kind: 'payout',
          text: `${v.pot.name} has ${naira(ready.amount)} that matured on ${shortDate(ready.since)} and has not been moved yet. Is this ${naira(near)} that money?`,
          move: { from: v.pot.id, amount: near },
        }
      }
    }
  }
  const twin = added.find((a) => state.txns.some((t) => t.potId === a.potId && t.type === a.type && t.amount === a.amount && Math.abs(daysBetween(t.date, a.date)) <= 1))
  if (!twin) return undefined
  return { kind: 'twice', text: `${naira(twin.amount)} ${twin.type === 'deposit' ? 'into' : 'out of'} ${potOf(state, twin.potId)?.name} is already logged around this date. Is this a second one?` }
}

function notesFor(state: State, entry: Exclude<Entry, CheckEntry>, change: Kobo): string[] {
  const notes: string[] = []
  const into = entry.type === 'paid' ? entry.parts : entry.type === 'moved' ? [{ potId: entry.to, amount: entry.amount }] : []
  const cal = new WorkCalendar(state.holidays)
  const earns = cal.valueDate(entry.date, entry.time, state.settings.cutoff)
  const late = cal.whyClosed(entry.date) ?? `after ${state.settings.cutoff === '14:00' ? '2:00pm' : state.settings.cutoff}`
  const mmf = into.filter((p) => potOf(state, p.potId)?.product === 'mmf')
  if (mmf.length > 0) {
    notes.push(
      earns === entry.date
        ? `${naira(sum(mmf))} in the MMF earns from ${shortDate(earns)}.`
        : `${naira(sum(mmf))} shows as on its way to the MMF and earns from ${shortDate(earns)} (sent on ${late.startsWith('after') ? `${shortDate(entry.date)}, ${late}` : late}).`,
    )
  }
  const flow = entry.type === 'moved' ? undefined : state.flows.find((f) => f.id === entry.flowId)
  const amount = entry.type === 'paid' ? sum(entry.parts) : entry.amount
  if (flow?.status === 'done') notes.push(`Added to ${flow.reason}, which you already logged.`)
  else if (flow) notes.push(amount === flow.amount ? `${flow.reason} is marked done.` : `${flow.reason} is marked done. The plan said ${naira(flow.amount)}; the real ${naira(amount)} is used from now on.`)
  if (entry.type === 'paid') {
    for (const p of entry.parts) {
      const bill = state.flows.find((f) => f.id === p.forBill)
      if (bill) notes.push(`${naira(p.amount)} waits in Fund 724 for ${bill.reason} on ${shortDate(bill.date)}.`)
    }
  }
  if (entry.type === 'moved') {
    notes.push(change >= 100 ? `Your total stays the same, apart from ${naira(change)} more interest than the app had worked out.` : 'Your total stays the same: this is money you already had.')
  }
  return notes
}

/** Taking money out of the MMF before its 30 days. */
function holdWarning(d: Derived, entry: Exclude<Entry, CheckEntry>): string | undefined {
  if (entry.type === 'paid') return undefined
  const view = d.pots.find((p) => p.pot.id === (entry.type === 'moved' ? entry.from : entry.potId))
  if (view?.pot.product !== 'mmf') return undefined
  const free = sum(view.holdings.filter((h) => !h.until || h.until <= entry.date))
  return entry.amount > free ? `Only ${naira(free)} of this pot is past its 30 days on ${longDate(entry.date)}. GT may refuse the rest.` : undefined
}

// ---- starting from a move in the plan ----

/** What a planned move means when you say it is done: which answer it is, already filled in. */
export function startFrom(state: State, d: Derived, row: LedgerRow): Start | undefined {
  const planPot = potFor(state, d.plan)
  const fund724 = potFor(state, 'fund724')
  const flows = new Map(state.flows.map((f) => [f.id, f]))
  const ids = row.covers ?? (row.flowId ? [row.flowId] : [])

  if (row.kind === 'request' || row.kind === 'bill' || row.kind === 'takeOut') {
    const flowId = row.flowId ?? ids[0]
    return planPot && flowId ? { type: 'bill', flowId, potId: planPot.id, amount: Math.abs(row.amount) } : undefined
  }
  if (row.kind === 'park') {
    const pot = fund724 ?? planPot
    return pot && row.flowId ? { type: 'paid', flowId: row.flowId, parts: [{ potId: pot.id, amount: row.amount }] } : undefined
  }
  if (!planPot) return undefined
  if (row.payout) {
    const lock = d.pots.find((p) => p.matured) ?? d.pots.find((p) => p.pot.product === 'piggyvest' && p.holdings.length > 0)
    if (lock) return { type: 'moved', from: lock.pot.id, to: planPot.id, amount: row.payout }
  }
  if (row.fromFund724 && fund724) return { type: 'moved', from: fund724.id, to: planPot.id, amount: row.amount }

  const sameDay = d.sim.ledger.filter((r) => r.date === row.date && r.status === 'planned')
  const covered = [...ids, ...sameDay.filter((r) => r.kind === 'invest').flatMap((r) => [r.flowId, ...(r.covers ?? [])])]
  const pay =
    covered.map((id) => (id ? flows.get(id) : undefined)).find((f) => f && f.status === 'planned' && isMoneyIn(f)) ??
    state.flows.filter((f) => f.status === 'planned' && isMoneyIn(f) && f.date <= row.date).sort((a, b) => (a.date < b.date ? 1 : -1))[0]
  if (!pay) return row.kind === 'lock' ? { type: 'moved', from: planPot.id, to: planPot.id, amount: row.amount } : undefined
  const aside: PaidPart[] = fund724 ? sameDay.filter((r) => r.kind === 'divert').map((r) => ({ potId: fund724.id, amount: r.amount, forBill: r.covers?.[0] })) : []
  const rest = pay.amount - sum(aside)
  return { type: 'paid', flowId: pay.id, parts: [...(rest > 0 ? [{ potId: planPot.id, amount: rest }] : []), ...aside] }
}

// ---- checking a pot against its provider ----

export interface BalanceMatch {
  ok: boolean
  /** What the app expects the provider to show if everything has landed. */
  expected: Kobo
  /** Recent money the balance does not include yet. */
  notShowing: PotTxn[]
  /** The balance without today's interest, when it has some: what the pot carries on from. */
  posted: Kobo
  /** What looks wrong, when it does not match. */
  problem?: string
}

/** Compares the balance a provider shows now with the app's figure for that pot. */
export function matchBalance(state: State, potId: string, balance: Kobo, now: Date): BalanceMatch {
  return matchOn(state, potId, balance, lagosNow(now).today)
}

/** Logged within the last week and not confirmed: it may not show yet. */
function recent(txns: PotTxn[], today: IsoDate): PotTxn[] {
  return txns.filter((t) => t.type !== 'statement' && !t.landed && t.date <= today && daysBetween(t.date, today) <= 7).slice(-8)
}

function matchOn(state: State, potId: string, balance: Kobo, today: IsoDate): BalanceMatch {
  const pot = potOf(state, potId)
  if (!pot) return { ok: false, expected: 0, notShowing: [], posted: balance, problem: 'Choose a pot' }
  // Providers post interest up to the end of yesterday; a figure with some of today's in it is right too.
  const view = valuePot(state, pot, today, 0)
  const room = matchTolerance(view.unchecked)
  const over = view.value - balance
  const maybe = recent(view.txns, today)
  let best: { txns: PotTxn[]; off: number } | undefined
  for (let bits = 0; bits < 2 ** maybe.length; bits += 1) {
    const txns = maybe.filter((_, i) => (bits >> i) & 1)
    const off = over - txns.reduce((n, t) => n + (t.type === 'deposit' ? t.amount : -t.amount), 0)
    if (off > room || off < -room - view.perDay) continue
    if (!best || txns.length < best.txns.length || (txns.length === best.txns.length && Math.abs(off) < Math.abs(best.off))) best = { txns, off }
  }
  if (best) return { ok: true, expected: view.value, notShowing: best.txns, posted: best.off < -room ? balance + best.off : balance }
  return { ok: false, expected: view.value, notShowing: [], posted: balance, problem: whatLooksWrong(state, pot, view.txns, over, room, today) }
}

function whatLooksWrong(state: State, pot: Pot, txns: PotTxn[], over: Kobo, room: Kobo, today: IsoDate): string {
  const gap = naira(Math.abs(over))
  const near = (amount: Kobo) => Math.abs(amount - Math.abs(over)) <= Math.max(room, Math.abs(over) * 0.02)
  if (over > 0) {
    const copy = txns.find((t, i) => t.type === 'deposit' && near(t.amount) && txns.some((u, j) => j < i && u.type === 'deposit' && u.amount === t.amount && Math.abs(daysBetween(u.date, t.date)) <= 3))
    if (copy) return `It shows ${gap} less than the app. ${naira(copy.amount)} on ${shortDate(copy.date)} looks logged twice.`
    const one = [...txns].reverse().find((t) => t.type === 'deposit' && near(t.amount))
    if (one) return `It shows ${gap} less than the app. That is about the ${naira(one.amount)} logged on ${shortDate(one.date)}: check it went to ${pot.name} and not somewhere else.`
    return `It shows ${gap} less than the app. Money may have left ${pot.name} without being logged, or something logged here went to another pot.`
  }
  const due = state.flows.find((f) => f.status === 'planned' && isMoneyIn(f) && (f.arrivesOn ?? f.date) <= addDays(today, 7) && near(f.amount))
  if (due) return `It shows ${gap} more than the app. ${due.reason} (${naira(due.amount)}) is planned but not logged yet: is that it?`
  return `It shows ${gap} more than the app. Most likely money that reached ${pot.name} and has not been logged.`
}
