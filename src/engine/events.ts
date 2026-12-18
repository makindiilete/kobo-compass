import { naira } from './format'
import type { LedgerKind, LedgerRow, Place } from './simulate'
import type { IsoDate, Kobo } from './types'

/**
 * The plan ledger has one row per step (park, plan-date money, send, request…).
 * This folds the steps of one flow into a single event, so the Plan page shows
 * "December savings" once, with its steps underneath. Presentation only: it
 * reads the ledger and never changes a figure.
 */

export interface EventStep {
  date: IsoDate
  text: string
  /** Something you do, not something that just happens. */
  action: boolean
  status: 'done' | 'planned'
}

export interface EventRow {
  /** The id of the event's first ledger row. */
  id: string
  /** The ledger rows folded into this event, in order. */
  rowIds: string[]
  /** The ledger row the amount comes from (the plan-date row of a flow). */
  primaryId: string
  /** The day of the first step: when you first need to look at it. */
  date: IsoDate
  /** The day of the last step. */
  endDate: IsoDate
  label: string
  /** Kept only when the event is a single row. */
  note?: string
  /** Kobo, positive = into savings, negative = out of savings. */
  amount: Kobo
  place: Place
  kinds: LedgerKind[]
  flowId?: string
  moved?: LedgerRow['moved']
  /** Something is left for you to do. */
  action: boolean
  status: 'done' | 'planned'
  /** Empty for a single-row event. */
  steps: EventStep[]
  /** Total of everything you hold at the end of the event's last step. */
  balance: Kobo
}

const PLAN_KINDS: LedgerKind[] = ['income', 'return', 'bill', 'takeOut']
const PRODUCT_PLACES: Place[] = ['mmf', 'fund724', 'piggyvest']

/** The flow a step belongs to, when it belongs to exactly one. */
function ownerOf(r: LedgerRow): string | undefined {
  const covers = r.covers ?? (r.flowId ? [r.flowId] : [])
  return covers.length === 1 ? covers[0] : undefined
}

function stepText(r: LedgerRow, primary: LedgerRow, eventLabel: string): string {
  if (r === primary) {
    if (r.kind === 'bill') return 'Bill is due'
    if (r.kind === 'takeOut') return 'Money goes out'
    return 'Money arrives'
  }
  if (r.kind === 'income') return r.place === 'fund724' ? 'Lands in Fund 724' : 'Money arrives'
  const text = r.note && r.note !== eventLabel ? `${r.label} · ${r.note}` : r.label
  // A step that moves a different amount than the event (a whole-pot re-lock, a part-bill request) says so.
  return Math.abs(r.amount) === Math.abs(primary.amount) ? text : `${text} · ${naira(Math.abs(r.amount))}`
}

function build(rows: LedgerRow[]): EventRow {
  const planRows = rows.filter((r) => PLAN_KINDS.includes(r.kind))
  const primary = planRows[planRows.length - 1] ?? rows[0]
  const first = rows[0]
  const last = rows[rows.length - 1]
  const single = rows.length === 1
  const pending = rows.some((r) => r.action && r.status !== 'done')
  const where = rows.filter((r) => PRODUCT_PLACES.includes(r.place)).pop()
  return {
    id: first.id,
    rowIds: rows.map((r) => r.id),
    primaryId: primary.id,
    date: first.date,
    endDate: last.date,
    label: single ? first.label : primary.label,
    note: single ? first.note : undefined,
    amount: primary.amount,
    place: single ? first.place : (where?.place ?? primary.place),
    kinds: rows.map((r) => r.kind),
    flowId: primary.flowId ?? rows.find((r) => r.flowId)?.flowId,
    moved: rows.find((r) => r.moved)?.moved,
    action: pending,
    status: rows.every((r) => r.status === 'done') ? 'done' : 'planned',
    // The plan-date row is not a step when it is also the event's first line: the row's own date says it.
    steps: single ? [] : rows.filter((r) => !(r === primary && r === first)).map((r) => ({ date: r.date, text: stepText(r, primary, primary.label), action: r.action, status: r.status })),
    balance: last.balance,
  }
}

/**
 * One event per flow, in date order. A step that is about several flows at once
 * (one "Send to the MMF" for two savings, a PiggyVest re-lock) stays its own row,
 * and so does anything with no flow (dividends, payouts).
 */
export function groupLedger(ledger: LedgerRow[]): EventRow[] {
  const byFlow = new Map<string, { rows: LedgerRow[]; from: number }>()
  const groups: { rows: LedgerRow[]; from: number }[] = []
  ledger.forEach((r, i) => {
    const owner = ownerOf(r)
    const group = owner ? byFlow.get(owner) : undefined
    if (group) {
      group.rows.push(r)
      return
    }
    const fresh = { rows: [r], from: i }
    groups.push(fresh)
    if (owner) byFlow.set(owner, fresh)
  })
  return groups
    .map((g) => ({ e: build(g.rows), from: g.from }))
    .sort((a, b) => (a.e.date < b.e.date ? -1 : a.e.date > b.e.date ? 1 : a.from - b.from))
    .map(({ e }) => e)
}
