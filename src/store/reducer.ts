import { naira } from '../engine/format'
import { record, resettle, summarise, type Entry } from '../engine/record'
import type { Flow, Holiday, Pot, PotTxn, RateEntry, Settings, State } from '../engine/types'

/**
 * Every edit the app can make, as a pure function of the state.
 * Each one is written to the change log, and the previous state is kept for undo.
 */
export type Action =
  | { type: 'load'; state: State }
  | { type: 'replace'; state: State }
  | { type: 'saveFlow'; flow: Flow }
  | { type: 'cancelFlow'; id: string; reason?: string }
  | { type: 'restoreFlow'; id: string }
  | { type: 'deleteFlow'; id: string }
  /** What happened, from the "What happened?" form: one answer, one change, one undo. */
  | { type: 'record'; entry: Entry }
  /** The provider's app shows this deposit already. */
  | { type: 'landed'; id: string }
  | { type: 'logTxn'; txn: PotTxn }
  | { type: 'editTxn'; txn: PotTxn }
  | { type: 'deleteTxn'; id: string }
  | { type: 'savePot'; pot: Pot }
  | { type: 'saveRate'; rate: RateEntry }
  | { type: 'deleteRate'; id: string }
  | { type: 'saveHoliday'; holiday: Holiday; previousDate?: string }
  | { type: 'deleteHoliday'; date: string }
  | { type: 'saveSettings'; settings: Settings }
  | { type: 'applyWhatIf'; actions: PlanAction[]; summary: string }
  | { type: 'undo' }

/** The edits a what-if trial may hold: changes to the plan, never real money. */
export type PlanAction = Extract<Action, { type: 'saveFlow' | 'cancelFlow' | 'restoreFlow' | 'deleteFlow' | 'saveRate' | 'deleteRate' | 'saveHoliday' | 'deleteHoliday' | 'saveSettings' }>

export interface History {
  state: State
  past: State[]
}

const UNDO_LIMIT = 50

export function historyReducer(history: History, action: Action): History {
  if (action.type === 'undo') {
    const previous = history.past[history.past.length - 1]
    return previous ? { state: previous, past: history.past.slice(0, -1) } : history
  }
  if (action.type === 'load') return { state: action.state, past: [] }
  const next = apply(history.state, action)
  if (next === history.state) return history
  return { state: next, past: [...history.past, history.state].slice(-UNDO_LIMIT) }
}

export function apply(state: State, action: Exclude<Action, { type: 'undo' | 'load' }>): State {
  switch (action.type) {
    case 'replace':
      return log(action.state, 'Restored from a backup file')
    case 'applyWhatIf': {
      // Every trial edit at once, logged as one change (and undone as one).
      const next = action.actions.reduce<State>((s, a) => apply(s, a), state)
      return log({ ...next, changes: state.changes }, `Applied what-if: ${action.summary}`)
    }
    case 'saveFlow': {
      const exists = state.flows.some((f) => f.id === action.flow.id)
      const flows = exists ? state.flows.map((f) => (f.id === action.flow.id ? action.flow : f)) : [...state.flows, action.flow]
      return log({ ...state, flows }, `${exists ? 'Edited' : 'Added'} ${action.flow.reason} (${naira(action.flow.amount)}, ${action.flow.date})`)
    }
    case 'cancelFlow':
    case 'restoreFlow': {
      const flow = state.flows.find((f) => f.id === action.id)
      if (!flow) return state
      const cancelling = action.type === 'cancelFlow'
      const status = cancelling ? 'cancelled' : 'planned'
      const cancelReason = cancelling ? action.reason?.trim() || undefined : undefined
      const flows = state.flows.map((f) => (f.id === action.id ? ({ ...f, status, actual: undefined, cancelReason } as Flow) : f))
      const note = cancelReason ? ` — ${cancelReason}` : ''
      return log({ ...state, flows }, `${cancelling ? 'Cancelled' : 'Restored'} ${flow.reason}${note}`)
    }
    case 'deleteFlow': {
      const flow = state.flows.find((f) => f.id === action.id)
      if (!flow) return state
      const txns = state.txns.map((t) => (t.settles === action.id ? { ...t, settles: undefined } : t.forBill === action.id ? { ...t, forBill: undefined } : t))
      return log({ ...state, flows: state.flows.filter((f) => f.id !== action.id), txns }, `Deleted ${flow.reason}`)
    }
    case 'record': {
      const next = record(state, action.entry, newId)
      return next === state ? state : log(next, summarise(state, action.entry))
    }
    case 'landed': {
      const txn = state.txns.find((t) => t.id === action.id)
      if (!txn) return state
      const txns = state.txns.map((t) => (t.id === action.id ? { ...t, landed: true } : t))
      return log({ ...state, txns }, `${naira(txn.amount)} now shows in ${state.pots.find((p) => p.id === txn.potId)?.name ?? 'a pot'}`)
    }
    case 'logTxn':
    case 'editTxn': {
      const editing = action.type === 'editTxn'
      const old = state.txns.find((t) => t.id === action.txn.id)
      const txns = editing ? state.txns.map((t) => (t.id === action.txn.id ? action.txn : otherSide(t, action.txn))) : [...state.txns, action.txn]
      let flows = state.flows
      // An edit that no longer settles a flow puts that flow back to planned, unless something else settles it.
      if (old?.settles && old.settles !== action.txn.settles) flows = resettle(flows, state.pots, state.txns, txns, old.settles)
      if (action.txn.settles) flows = resettle(flows, state.pots, state.txns, txns, action.txn.settles)
      const pot = state.pots.find((p) => p.id === action.txn.potId)
      const flow = flows.find((f) => f.id === action.txn.settles)
      const what = action.txn.type === 'statement' ? 'statement check' : action.txn.type
      return log(
        { ...state, txns, flows },
        `${editing ? 'Edited' : 'Logged'} ${naira(action.txn.amount)} ${what} in ${pot?.name ?? 'a pot'}${flow ? ` (settles ${flow.reason})` : ''}`,
      )
    }
    case 'deleteTxn': {
      const txn = state.txns.find((t) => t.id === action.id)
      if (!txn) return state
      // A move is one thing with two sides: deleting one side deletes both.
      const txns = state.txns.filter((t) => t.id !== action.id && !(txn.moveId && t.moveId === txn.moveId))
      const flows = txn.settles ? resettle(state.flows, state.pots, state.txns, txns, txn.settles) : state.flows
      return log({ ...state, txns, flows }, `Deleted ${naira(txn.amount)} ${txn.type} of ${txn.date}`)
    }
    case 'savePot': {
      const exists = state.pots.some((p) => p.id === action.pot.id)
      const pots = exists ? state.pots.map((p) => (p.id === action.pot.id ? action.pot : p)) : [...state.pots, action.pot]
      return log({ ...state, pots }, `${exists ? 'Edited' : 'Opened'} pot ${action.pot.name}`)
    }
    case 'saveRate': {
      const exists = state.rates.some((r) => r.id === action.rate.id)
      const rates = exists ? state.rates.map((r) => (r.id === action.rate.id ? action.rate : r)) : [...state.rates, action.rate]
      return log({ ...state, rates }, `Rate ${action.rate.rate}% for ${action.rate.product} from ${action.rate.from}`)
    }
    case 'deleteRate':
      return log({ ...state, rates: state.rates.filter((r) => r.id !== action.id) }, 'Deleted a rate')
    case 'saveHoliday': {
      const others = state.holidays.filter((h) => h.date !== (action.previousDate ?? action.holiday.date))
      const holidays = [...others, action.holiday].sort((a, b) => (a.date < b.date ? -1 : 1))
      return log({ ...state, holidays }, `Holiday ${action.holiday.name} on ${action.holiday.date}`)
    }
    case 'deleteHoliday':
      return log({ ...state, holidays: state.holidays.filter((h) => h.date !== action.date) }, `Removed the holiday on ${action.date}`)
    case 'saveSettings':
      return log({ ...state, settings: action.settings }, 'Changed settings')
  }
}

/** The other side of a move follows an edit to its amount, date or time. */
function otherSide(t: PotTxn, edited: PotTxn): PotTxn {
  return edited.moveId && t.moveId === edited.moveId ? { ...t, amount: edited.amount, date: edited.date, time: edited.time } : t
}

function log(state: State, summary: string): State {
  const entry = { id: newId('c'), at: new Date().toISOString(), summary }
  return { ...state, changes: [entry, ...state.changes].slice(0, 500) }
}

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}
