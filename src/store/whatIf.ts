import { monthLabel, naira, shortDate } from '../engine/format'
import type { Flow, IsoDate, Kobo, Product, State } from '../engine/types'
import { newId, type Action, type PlanAction } from './reducer'

/** One trial change, as the user asked for it: a label for its tag and the plan edits it makes. */
export interface WhatIfStep {
  id: string
  label: string
  actions: PlanAction[]
}

const PLAN_ACTIONS = new Set<Action['type']>(['saveFlow', 'cancelFlow', 'restoreFlow', 'deleteFlow', 'saveRate', 'deleteRate', 'saveHoliday', 'deleteHoliday', 'saveSettings'])

/** True for an edit a trial may hold; real money (transactions, pots, restores) never goes into one. */
export function isPlanAction(action: Action): action is PlanAction {
  return PLAN_ACTIONS.has(action.type)
}

/**
 * Save a different amount each month: every planned monthly savings entry that arrives in
 * [from, until] (months, `YYYY-MM`) gets `amount` more (`add`), or becomes `amount` (`set`).
 * Done entries stay as they were.
 */
export function monthlySavings(state: State, amount: Kobo, from: string, until?: string, mode: 'add' | 'set' = 'add'): WhatIfStep {
  const series = savingsSeries(state)
  const inRange = (f: Flow) => {
    const month = (f.arrivesOn ?? f.date).slice(0, 7)
    return month >= from && (!until || month <= until)
  }
  const actions: PlanAction[] = state.flows
    .filter((f) => f.kind === 'income' && f.status === 'planned' && f.seriesId === series && inRange(f))
    .map((f) => ({ type: 'saveFlow', flow: { ...f, amount: mode === 'add' ? f.amount + amount : amount } }))
  const span = until ? `${monthLabel(`${from}-01`)} to ${monthLabel(`${until}-01`)}` : `from ${monthLabel(`${from}-01`)}`
  return { id: newId('w'), label: mode === 'add' ? `Save ${naira(amount)} more a month ${span}` : `Save ${naira(amount)} a month ${span}`, actions }
}

/** Money in or out once, on a date. */
export function oneOff(direction: 'in' | 'out', reason: string, amount: Kobo, date: IsoDate): WhatIfStep {
  const flow: Flow = { id: newId('f'), kind: direction === 'in' ? 'income' : 'bill', amount, date, reason, status: 'planned' }
  return { id: newId('w'), label: `${reason}: ${direction === 'in' ? '+' : '−'}${naira(amount)} on ${shortDate(date)}`, actions: [{ type: 'saveFlow', flow }] }
}

/** A product's rate changes from a date. */
export function rateFrom(product: Product, productName: string, rate: number, from: IsoDate): WhatIfStep {
  return {
    id: newId('w'),
    label: `${productName} at ${rate}% from ${shortDate(from)}`,
    actions: [{ type: 'saveRate', rate: { id: newId('r'), product, rate, from, source: 'manual', note: 'What-if' } }],
  }
}

/** An edit made on a page while a trial is on (Plan → change, cancel or add a move). */
export function pageEdit(action: PlanAction, state: State): WhatIfStep {
  return { id: newId('w'), label: describe(action, state), actions: [action] }
}

/** The monthly savings series: the series most income entries belong to. */
function savingsSeries(state: State): string | undefined {
  const counts = new Map<string, number>()
  for (const f of state.flows) if (f.kind === 'income' && f.seriesId) counts.set(f.seriesId, (counts.get(f.seriesId) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
}

function describe(action: PlanAction, state: State): string {
  const flowName = (id: string) => state.flows.find((f) => f.id === id)?.reason ?? 'a move'
  switch (action.type) {
    case 'saveFlow':
      return `${action.flow.reason}: ${naira(action.flow.amount)} on ${shortDate(action.flow.date)}`
    case 'cancelFlow':
      return action.reason ? `Cancel ${flowName(action.id)} (${action.reason})` : `Cancel ${flowName(action.id)}`
    case 'restoreFlow':
      return `Restore ${flowName(action.id)}`
    case 'deleteFlow':
      return `Delete ${flowName(action.id)}`
    case 'saveRate':
      return `${action.rate.product} at ${action.rate.rate}% from ${shortDate(action.rate.from)}`
    case 'deleteRate':
      return 'Remove a rate'
    case 'saveHoliday':
      return `Holiday on ${shortDate(action.holiday.date)}`
    case 'deleteHoliday':
      return `No holiday on ${shortDate(action.date)}`
    case 'saveSettings':
      return 'Change settings'
  }
}
