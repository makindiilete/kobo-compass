import type { Holiday } from './types'

/**
 * Nigerian public holidays. Islamic holidays (approx) follow the moon and wait
 * for the Federal Government's announcement: edit them on the Plan page when it comes.
 */
export const NIGERIAN_HOLIDAYS: Holiday[] = [
  { date: '2026-12-25', name: 'Christmas Day' },
  { date: '2026-12-28', name: 'Boxing Day (observed)' },
  { date: '2027-01-01', name: "New Year's Day" },
  { date: '2027-03-10', name: 'Eid al-Fitr', approx: true },
  { date: '2027-03-11', name: 'Eid al-Fitr holiday', approx: true },
  { date: '2027-03-26', name: 'Good Friday' },
  { date: '2027-03-29', name: 'Easter Monday' },
  { date: '2027-05-03', name: "Workers' Day (observed)" },
  { date: '2027-05-17', name: 'Eid al-Adha', approx: true },
  { date: '2027-05-18', name: 'Eid al-Adha holiday', approx: true },
  { date: '2027-06-14', name: 'Democracy Day (observed)' },
  { date: '2027-08-16', name: 'Eid-el-Maulud', approx: true },
  { date: '2027-10-01', name: 'Independence Day' },
  { date: '2027-12-27', name: 'Christmas Day (observed)' },
  { date: '2027-12-28', name: 'Boxing Day (observed)' },
  { date: '2028-01-03', name: "New Year's Day (observed)" },
  { date: '2028-02-28', name: 'Eid al-Fitr', approx: true },
  { date: '2028-02-29', name: 'Eid al-Fitr holiday', approx: true },
  { date: '2028-04-14', name: 'Good Friday' },
  { date: '2028-04-17', name: 'Easter Monday' },
  { date: '2028-05-01', name: "Workers' Day" },
  { date: '2028-05-05', name: 'Eid al-Adha', approx: true },
  { date: '2028-05-08', name: 'Eid al-Adha holiday', approx: true },
  { date: '2028-06-12', name: 'Democracy Day' },
]
