import { toDay, weekday } from './calendar'
import type { IsoDate, Kobo } from './types'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const whole = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 0 })
const exact = new Intl.NumberFormat('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** ₦1,234,567 (kobo rounded to the nearest naira). */
export function naira(kobo: Kobo): string {
  const n = Math.round(kobo / 100)
  return `${n < 0 ? '−' : ''}₦${whole.format(Math.abs(n))}`
}

/** ₦1,234,567.89 */
export function nairaExact(kobo: Kobo): string {
  return `${kobo < 0 ? '−' : ''}₦${exact.format(Math.abs(kobo) / 100)}`
}

/** +₦1,234 or −₦1,234 */
export function nairaSigned(kobo: Kobo): string {
  const n = Math.round(kobo / 100)
  return `${n < 0 ? '−' : '+'}₦${whole.format(Math.abs(n))}`
}

/** Naira typed in a form → kobo. */
export function toKobo(naira: number): Kobo {
  return Math.round(naira * 100)
}

export function fromKobo(kobo: Kobo): number {
  return kobo / 100
}

/** Thu 24 Dec 2026 */
export function longDate(date: IsoDate): string {
  const [y, m, d] = date.split('-').map(Number)
  return `${DAYS[weekday(date)]} ${d} ${MONTHS[m - 1]} ${y}`
}

/** Thu 24 Dec */
export function shortDate(date: IsoDate): string {
  const [, m, d] = date.split('-').map(Number)
  return `${DAYS[weekday(date)]} ${d} ${MONTHS[m - 1]}`
}

/** Dec 2026 */
export function monthLabel(date: IsoDate): string {
  const [y, m] = date.split('-').map(Number)
  return `${MONTHS[m - 1]} ${y}`
}

/** "today", "tomorrow", "in 5 days", "3 days ago" */
export function relativeDays(date: IsoDate, today: IsoDate): string {
  const n = toDay(date) - toDay(today)
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  if (n === -1) return 'yesterday'
  return n > 0 ? `in ${n} days` : `${-n} days ago`
}

export function percent(rate: number): string {
  return `${rate.toFixed(2).replace(/\.?0+$/, '')}%`
}
