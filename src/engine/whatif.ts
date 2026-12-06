import type { Derived } from './derive'
import { longDate } from './format'
import type { LedgerRow } from './simulate'
import type { IsoDate, Kobo } from './types'

export interface WhatIfRow {
  label: string
  real: Kobo
  trial: Kobo
}

export interface WhatIfBill {
  reason: string
  due: IsoDate
  real: string
  trial: string
}

export interface WhatIfComparison {
  rows: WhatIfRow[]
  /** Bills whose route changes (paid from savings, a smaller request, no longer short…). */
  bills: WhatIfBill[]
}

/** What a trial changes, on the figures you plan by: your plan (real) against the trial. */
export function compareWhatIf(real: Derived, trial: Derived, end: IsoDate): WhatIfComparison {
  const horizon = real.year.horizon
  const nextDividend = (d: Derived) => d.sim.ledger.find((r) => r.kind === 'dividend' && r.date >= d.today)
  const dividend = nextDividend(real)
  const rows: WhatIfRow[] = [
    { label: `Interest by ${longDate(horizon)}`, real: real.year.interest[real.plan], trial: trial.year.interest[trial.plan] },
    { label: `Savings on ${longDate(horizon)}`, real: real.sim.balanceOn(horizon), trial: trial.sim.balanceOn(horizon) },
    ...(dividend ? [{ label: `MMF dividend on ${longDate(dividend.date)}`, real: dividend.amount, trial: nextDividend(trial)?.amount ?? 0 }] : []),
  ]
  if (end !== horizon) {
    rows.push({ label: `Interest by ${longDate(end)}`, real: real.sim.interestBy(end), trial: trial.sim.interestBy(end) })
    rows.push({ label: `Savings on ${longDate(end)}`, real: real.sim.balanceOn(end), trial: trial.sim.balanceOn(end) })
  }
  const bills: WhatIfBill[] = []
  for (const t of trial.bills) {
    const r = real.bills.find((b) => b.flowId === t.flowId)
    if (r && r.note !== t.note) bills.push({ reason: t.reason, due: t.due, real: r.note, trial: t.note })
  }
  return { rows, bills }
}

/**
 * Pair each row of the trial's ledger with the same row in your plan's ledger, so a menu can show
 * "was ₦X" beside it. Rows are matched by what they are (date, kind, the planned move, where),
 * since row ids are only positions. A trial row with no match is new.
 */
export function matchRows(real: LedgerRow[], trial: LedgerRow[]): Map<string, LedgerRow> {
  const key = (r: LedgerRow) => `${r.date}|${r.kind}|${r.flowId ?? r.label}|${r.place}`
  const pool = new Map<string, LedgerRow[]>()
  for (const r of real) pool.set(key(r), [...(pool.get(key(r)) ?? []), r])
  const out = new Map<string, LedgerRow>()
  for (const t of trial) {
    const match = pool.get(key(t))?.shift()
    if (match) out.set(t.id, match)
  }
  return out
}
