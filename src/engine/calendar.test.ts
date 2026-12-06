import { describe, expect, it } from 'vitest'
import { monthEnds, WorkCalendar } from './calendar'
import { NIGERIAN_HOLIDAYS } from './holidays'

const cal = new WorkCalendar(NIGERIAN_HOLIDAYS)

describe('working days', () => {
  it('names why a day is closed', () => {
    expect(cal.whyClosed('2026-12-25')).toBe('Christmas Day')
    expect(cal.whyClosed('2026-12-26')).toBe('Saturday')
    expect(cal.whyClosed('2026-12-27')).toBe('Sunday')
    expect(cal.whyClosed('2026-12-29')).toBeUndefined()
  })

  it('moves a plan date that lands on a closed day to the next working day', () => {
    // 1 Jan holiday, 2–3 Jan weekend
    expect(cal.onOrAfter('2027-01-02')).toBe('2027-01-04')
  })

  it('counts working days back for a withdrawal request', () => {
    // Rent due Wed 30 Jun 2027: request on Mon 28 Jun
    expect(cal.workingDaysBefore('2027-06-30', 2)).toBe('2027-06-28')
    // Skips the Christmas and Boxing Day holidays
    expect(cal.workingDaysBefore('2026-12-29', 2)).toBe('2026-12-23')
  })
})

describe('value date and the 2:00pm cut-off', () => {
  it('earns the same day before 2pm on a working day', () => {
    expect(cal.valueDate('2026-12-24', '13:59', '14:00')).toBe('2026-12-24')
  })
  it('earns from the next working day after 2pm', () => {
    // Thu 24 Dec after 2pm: Christmas, weekend, Boxing Day → Tue 29 Dec
    expect(cal.valueDate('2026-12-24', '15:00', '14:00')).toBe('2026-12-29')
  })
  it('earns from Monday when sent on Sunday', () => {
    expect(cal.valueDate('2026-12-06', '09:00', '14:00')).toBe('2026-12-07')
  })
})

describe('monthEnds', () => {
  it('lists every month-end, leap years included', () => {
    expect(monthEnds('2027-12-15', '2028-03-01')).toEqual(['2027-12-31', '2028-01-31', '2028-02-29', '2028-03-31'])
  })
})
