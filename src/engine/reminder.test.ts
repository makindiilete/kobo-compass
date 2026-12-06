import { describe, expect, it } from 'vitest'
import { derive } from './derive'
import { reminderMessage } from './reminder'
import { sampleState } from './sample'

describe('Telegram reminder', () => {
  it('stays quiet when nothing is due', () => {
    const s = sampleState()
    expect(reminderMessage(s, derive(s, new Date('2026-12-10T09:27:00Z')), 'morning')).toBeUndefined()
  })

  it('on Thu 24 Dec reminds you to park the salary before 2pm', () => {
    const s = sampleState()
    const text = reminderMessage(s, derive(s, new Date('2026-12-24T09:27:00Z')), 'morning')!
    expect(text).toContain('<b>Today</b>: Park your December salary, ₦400,000, in Fund 724')
  })

  it('warns the day before', () => {
    const s = sampleState()
    expect(reminderMessage(s, derive(s, new Date('2026-12-23T09:27:00Z')), 'morning')).toContain('<b>Tomorrow</b>')
    expect(reminderMessage(s, derive(s, new Date('2026-12-23T11:57:00Z')), 'cutoff')).toBeUndefined()
  })
})
