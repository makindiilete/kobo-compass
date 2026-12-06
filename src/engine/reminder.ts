import { addDays } from './calendar'
import type { Derived } from './derive'
import { describeMove } from './describe'
import { longDate, naira } from './format'
import type { State } from './types'

export type Slot = 'morning' | 'cutoff'

/**
 * The Telegram message for a reminder run, or undefined when nothing is due.
 * - morning (10:27): what is due today and tomorrow.
 * - cutoff (12:57): only today's moves, as a last call before 2:00pm.
 * `time` is the Lagos time the run really started (GitHub can start it late).
 */
export function reminderMessage(state: State, d: Derived, slot: Slot, time: string): string | undefined {
  const pastCutoff = time >= state.settings.cutoff
  // A last call after the cut-off is no use: stay quiet.
  if (slot === 'cutoff' && pastCutoff) return undefined
  const tomorrow = addDays(d.today, 1)
  const due = d.sim.ledger.filter((r) => r.action && r.status === 'planned' && (r.date === d.today || (slot === 'morning' && r.date === tomorrow)))
  if (due.length === 0) return undefined
  const lines: string[] = [slot === 'cutoff' ? '⏰ <b>About an hour to the 2:00pm cut-off</b>' : `🧭 <b>Kobo Compass · ${longDate(d.today)}</b>`]
  for (const r of due) {
    const m = describeMove(r, state, d.sim.bills)
    lines.push('', `${r.date === d.today ? '<b>Today</b>' : '<b>Tomorrow</b>'}: ${escape(m.title)}`)
    if (m.detail) lines.push(escape(m.detail))
  }
  if (pastCutoff && due.some((r) => r.date === d.today)) {
    lines.push('', `⚠️ This reminder ran late: the ${CUTOFF_LABEL(state)} cut-off has passed. Money sent now earns from ${longDate(d.cutoff.earnsFrom)}.`)
  } else if (!d.cutoff.earnsToday && slot === 'morning') {
    lines.push('', `Money sent now earns from ${longDate(d.cutoff.earnsFrom)}.`)
  }
  lines.push('', `All your money: ${naira(d.total.value)} (+${naira(d.total.perDay)} a day)`)
  return lines.join('\n')
}

function CUTOFF_LABEL(state: State): string {
  return state.settings.cutoff === '14:00' ? '2:00pm' : state.settings.cutoff
}

function escape(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
