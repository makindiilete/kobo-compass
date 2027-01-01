import { addDays, daysBetween, WorkCalendar } from './calendar'
import { idleCost, type Derived } from './derive'
import { describeMove } from './describe'
import { longDate, naira, shortDate } from './format'
import type { IsoDate, State } from './types'

export type Slot = 'morning' | 'cutoff'

/** ₦1,000,000, the amount the "what waiting costs" line is worked out for. */
const ONE_MILLION = 100_000_000

/**
 * The Telegram message for a reminder run, or undefined when nothing is due.
 * - morning (10:27): what is due today and up to the next working day (Friday includes Monday).
 * - cutoff (12:57): today's moves as a last call before 2:00pm, and, on the last working day
 *   before a weekend or holiday, a warning even when nothing is due.
 * `time` is the Lagos time the run really started (GitHub can start it late).
 */
export function reminderMessage(state: State, d: Derived, slot: Slot, time: string): string | undefined {
  const pastCutoff = time >= state.settings.cutoff
  // A last call after the cut-off is no use: stay quiet.
  if (slot === 'cutoff' && pastCutoff) return undefined
  const cal = new WorkCalendar(state.holidays)
  const nextWorkingDay = cal.onOrAfter(addDays(d.today, 1))
  const lastBeforeBreak = breakAhead(cal, d.today, nextWorkingDay)
  const until = slot === 'morning' ? nextWorkingDay : d.today
  const due = d.sim.ledger.filter((r) => r.action && r.status === 'planned' && r.date >= d.today && r.date <= until)
  if (due.length === 0 && !(slot === 'cutoff' && lastBeforeBreak)) return undefined

  const lines: string[] = [slot === 'cutoff' ? '⏰ <b>About an hour to the 2:00pm cut-off</b>' : `🧭 <b>Kobo Compass · ${longDate(d.today)}</b>`]
  for (const r of due) {
    const m = describeMove(r, state, d.sim.bills)
    lines.push('', `<b>${dayLabel(r.date, d.today)}</b>: ${escape(m.title)}`)
    if (m.detail) lines.push(escape(m.detail))
  }
  if (pastCutoff && due.some((r) => r.date === d.today)) {
    lines.push('', `⚠️ This reminder ran late: the ${cutoffLabel(state)} cut-off has passed. Money sent now earns from ${longDate(d.cutoff.earnsFrom)}.`)
  } else if (lastBeforeBreak && !pastCutoff) {
    lines.push('', breakWarning(state, cal, d.today, nextWorkingDay))
  } else if (!d.cutoff.earnsToday && slot === 'morning') {
    lines.push('', `Money sent now earns from ${longDate(d.cutoff.earnsFrom)}.`)
  }
  lines.push('', `All your money: ${naira(d.total.landed)} (+${naira(d.total.perDay)} a day)`)
  if (d.total.onTheWay > 0) lines.push(`Plus ${naira(d.total.onTheWay)} on its way, not earning yet.`)
  return lines.join('\n')
}

/** True on a working day followed by a weekend or holiday. */
function breakAhead(cal: WorkCalendar, today: IsoDate, nextWorkingDay: IsoDate): boolean {
  return cal.isWorkingDay(today) && daysBetween(today, nextWorkingDay) > 1
}

function dayLabel(date: IsoDate, today: IsoDate): string {
  if (date === today) return 'Today'
  if (date === addDays(today, 1)) return 'Tomorrow'
  return shortDate(date)
}

function escape(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function cutoffLabel(state: State): string {
  return state.settings.cutoff === '14:00' ? '2:00pm' : state.settings.cutoff
}

/** "Last working day before Christmas Day and the weekend: …" with what waiting costs. */
function breakWarning(state: State, cal: WorkCalendar, today: IsoDate, nextWorkingDay: IsoDate): string {
  const idleDays = daysBetween(today, nextWorkingDay)
  const cost = idleCost(state, idleDays, ONE_MILLION, today)
  return (
    `📅 Last working day before ${breakName(cal, today, nextWorkingDay)}. ` +
    `Money sent after ${cutoffLabel(state)} today earns only from ${longDate(nextWorkingDay)}: ` +
    `${idleDays} days without interest, about ${naira(cost)} on every ₦1,000,000.`
  )
}

/** The closed days between today and the next working day, in words. */
function breakName(cal: WorkCalendar, today: IsoDate, nextWorkingDay: IsoDate): string {
  const names: string[] = []
  let weekend = false
  for (let day = addDays(today, 1); day < nextWorkingDay; day = addDays(day, 1)) {
    const holiday = cal.holiday(day)
    if (holiday) names.push(holiday.name)
    else weekend = true
  }
  if (weekend) names.push('the weekend')
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]
}
