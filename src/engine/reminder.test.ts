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

  it('a morning reminder that starts after 2pm says the cut-off has passed', () => {
    const s = sampleState()
    const text = reminderMessage(s, derive(s, new Date('2026-12-24T13:20:00Z')), 'morning', '14:20')!
    expect(text).toContain('<b>Today</b>: Put your December savings')
    expect(text).toContain('ran late: the 2:00pm cut-off has passed')
  })
})
