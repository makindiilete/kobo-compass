import { describe, expect, it } from 'vitest'
import { derive } from './derive'
import { reminderMessage } from './reminder'
import { sampleState } from './sample'

describe('Telegram reminder', () => {
  it('stays quiet when nothing is due', () => {
    const s = sampleState()
    expect(reminderMessage(s, derive(s, new Date('2026-12-10T09:27:00Z')), 'morning', '10:27')).toBeUndefined()
  })

  it('on Thu 24 Dec reminds you to park the savings before 2pm', () => {
    const s = sampleState()
    const text = reminderMessage(s, derive(s, new Date('2026-12-24T09:27:00Z')), 'morning', '10:27')!
    expect(text).toContain('<b>Today</b>: Put your December savings, ₦400,000, in Fund 724')
  })

  it('warns the day before', () => {
    const s = sampleState()
    expect(reminderMessage(s, derive(s, new Date('2026-12-23T09:27:00Z')), 'morning', '10:27')).toContain('<b>Tomorrow</b>')
    expect(reminderMessage(s, derive(s, new Date('2026-12-23T11:57:00Z')), 'cutoff', '12:57')).toBeUndefined()
  })

  it('a last call that starts after 2pm stays quiet', () => {
    const s = sampleState()
    expect(reminderMessage(s, derive(s, new Date('2026-12-24T11:57:00Z')), 'cutoff', '12:57')).toContain('About an hour')
    expect(reminderMessage(s, derive(s, new Date('2026-12-24T13:20:00Z')), 'cutoff', '14:20')).toBeUndefined()
  })

  it('on a Friday morning names Monday’s move, not just tomorrow’s', () => {
    const s = sampleState()
    const text = reminderMessage(s, derive(s, new Date('2027-01-29T09:27:00Z')), 'morning', '10:27')!
    expect(text).toContain('<b>Mon 1 Feb</b>: ')
  })

  it('warns before a weekend at 12:57 even when nothing is due', () => {
    const s = sampleState()
    const text = reminderMessage(s, derive(s, new Date('2026-12-11T11:57:00Z')), 'cutoff', '12:57')!
    expect(text).toContain('Last working day before the weekend')
    expect(text).toContain('earns only from Mon 14 Dec 2026: 3 days without interest')
  })

  it('names the holidays in a long break', () => {
    const s = sampleState()
    const text = reminderMessage(s, derive(s, new Date('2026-12-24T11:57:00Z')), 'cutoff', '12:57')!
    expect(text).toContain('Last working day before Christmas Day, Boxing Day (observed) and the weekend')
    expect(text).toContain('earns only from Tue 29 Dec 2026: 5 days without interest')
  })

  it('stays quiet at 12:57 on an ordinary day with nothing due', () => {
    const s = sampleState()
    expect(reminderMessage(s, derive(s, new Date('2026-12-10T11:57:00Z')), 'cutoff', '12:57')).toBeUndefined()
  })

  it('a morning reminder that starts after 2pm says the cut-off has passed', () => {
    const s = sampleState()
    const text = reminderMessage(s, derive(s, new Date('2026-12-24T13:20:00Z')), 'morning', '14:20')!
    expect(text).toContain('<b>Today</b>: Put your December savings')
    expect(text).toContain('ran late: the 2:00pm cut-off has passed')
  })
})
