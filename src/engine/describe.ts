import { WorkCalendar } from './calendar'
import { naira, shortDate } from './format'
import type { BillPlan, LedgerRow } from './simulate'
import type { State } from './types'

const PLACE: Record<string, string> = { mmf: 'the MMF', fund724: 'Fund 724', piggyvest: 'PiggyVest' }

/** The next move as a headline and a plain-English explanation. */
export function describeMove(row: LedgerRow, state: State, bills: BillPlan[]): { title: string; detail: string } {
  const amount = naira(Math.abs(row.amount))
  const cutoff = state.settings.cutoff === '14:00' ? '2:00pm' : state.settings.cutoff
  switch (row.kind) {
    case 'park': {
      const flow = state.flows.find((f) => f.id === row.flowId)
      const paid = bills.filter((b) => b.fromParked > 0 && flow && b.due === flow.date)
      const used = paid.reduce((n, b) => n + b.fromParked, 0)
      const parts = paid.map((b) => `${b.reason} (${naira(b.fromParked)}) come out of it on ${shortDate(b.due)}, as Fund 724 pays out in minutes.`)
      const rest = Math.max(0, Math.abs(row.amount) - used)
      const joinDate = flow ? shortDate(state.settings.plan === 'piggyvest' ? flow.date : nextInvest(flow.date, state)) : ''
      const joins = flow
        ? rest > 0
          ? ` The ${used > 0 ? 'other ' : ''}${naira(rest)} plus interest joins ${PLACE[state.settings.plan]} on ${joinDate}.`
          : ` Any interest it earns joins ${PLACE[state.settings.plan]} on ${joinDate}.`
        : ''
      return { title: `Put your ${flow?.reason ?? 'savings'}, ${amount}, in Fund 724`, detail: `${parts.join(' ')}${joins}`.trim() }
    }
    case 'invest':
      return { title: `Send ${amount} to ${PLACE[row.place] ?? row.place} before ${cutoff}`, detail: row.note ? `From: ${row.note}.${row.moved ? ` Moved from ${shortDate(row.moved.from)} (${row.moved.why}).` : ''}` : '' }
    case 'request': {
      const bill = bills.find((b) => row.covers?.includes(b.flowId)) ?? bills.find((b) => b.requestOn === row.date && row.label.includes(b.reason))
      const due = bill ? ` (${naira(bill.amount)}, due ${shortDate(bill.due)})` : ''
      const via = bill && bill.viaFund724 > 0 ? ` ${naira(bill.viaFund724)} more is already waiting in Fund 724.` : ''
      return { title: `Request ${amount} from the MMF before ${cutoff}`, detail: `For ${bill?.reason ?? 'a bill'}${due}. It stops earning today and lands by ${bill ? shortDate(bill.haveBy) : 'the due date'}.${via}` }
    }
    case 'divert':
      return { title: `Put ${amount} in Fund 724 instead of the MMF`, detail: `${row.note ?? ''}. It waits in Fund 724 and pays out in minutes when the bill is due.` }
    case 'lock':
      return { title: `${row.label}: ${amount}`, detail: 'PiggyVest pays matured money to Flexi; lock it again by hand.' }
    default:
      return { title: `${row.label}: ${amount}`, detail: row.note ?? '' }
  }
}

function nextInvest(planDate: string, state: State): string {
  return new WorkCalendar(state.holidays).onOrAfter(planDate)
}
