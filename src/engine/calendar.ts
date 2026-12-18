import type { Holiday, IsoDate } from './types'

/**
 * Working days, holidays and the 2:00pm cut-off.
 * Dates are handled as whole days (UTC midnight) so time zones never shift them.
 */

const DAY_MS = 86_400_000

export function toDay(date: IsoDate): number {
  const [y, m, d] = date.split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS)
}

export function fromDay(day: number): IsoDate {
  return new Date(day * DAY_MS).toISOString().slice(0, 10)
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromDay(toDay(date) + days)
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return toDay(to) - toDay(from)
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(date: IsoDate): number {
  return new Date(toDay(date) * DAY_MS).getUTCDay()
}

export class WorkCalendar {
  private readonly holidays: Map<IsoDate, Holiday>

  constructor(holidays: Holiday[]) {
    this.holidays = new Map(holidays.map((h) => [h.date, h]))
  }

  holiday(date: IsoDate): Holiday | undefined {
    return this.holidays.get(date)
  }

  isWorkingDay(date: IsoDate): boolean {
    const wd = weekday(date)
    return wd !== 0 && wd !== 6 && !this.holidays.has(date)
  }

  /** Why a date is not a working day, in words ("Saturday", "Christmas Day"). */
  whyClosed(date: IsoDate): string | undefined {
    const h = this.holidays.get(date)
    if (h) return h.name
    const wd = weekday(date)
    if (wd === 6) return 'Saturday'
    if (wd === 0) return 'Sunday'
    return undefined
  }

  /** The date itself if it is a working day, else the next working day. */
  onOrAfter(date: IsoDate): IsoDate {
    let d = date
    while (!this.isWorkingDay(d)) d = addDays(d, 1)
    return d
  }

  /** The date itself if it is a working day, else the working day before it. */
  onOrBefore(date: IsoDate): IsoDate {
    let d = date
    while (!this.isWorkingDay(d)) d = addDays(d, -1)
    return d
  }

  /** `count` working days before `date` (date itself not counted). */
  workingDaysBefore(date: IsoDate, count: number): IsoDate {
    let d = date
    let left = count
    while (left > 0) {
      d = addDays(d, -1)
      if (this.isWorkingDay(d)) left -= 1
    }
    return d
  }

  /**
   * The day money starts earning. Sent on a working day before the cut-off:
   * that day. After the cut-off, or on a weekend or holiday: the next working day.
   */
  valueDate(date: IsoDate, time: string | undefined, cutoff: string): IsoDate {
    if (this.isWorkingDay(date) && (!time || time < cutoff)) return date
    return this.onOrAfter(addDays(date, 1))
  }
}

export function isQuarterEnd(date: IsoDate): boolean {
  const md = date.slice(5)
  return md === '03-31' || md === '06-30' || md === '09-30' || md === '12-31'
}

export function monthEnd(year: number, month1: number): IsoDate {
  return fromDay(Math.round(Date.UTC(year, month1, 0) / DAY_MS))
}

/** Every month-end from the month of `from` to the month of `to`, inclusive. */
export function monthEnds(from: IsoDate, to: IsoDate): IsoDate[] {
  if (from > to) return []
  const out: IsoDate[] = []
  let y = Number(from.slice(0, 4))
  let m = Number(from.slice(5, 7))
  const endKey = to.slice(0, 7)
  while (`${y}-${String(m).padStart(2, '0')}` <= endKey) {
    out.push(monthEnd(y, m))
    m += 1
    if (m === 13) {
      m = 1
      y += 1
    }
  }
  return out
}
