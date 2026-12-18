import { describe, expect, it } from 'vitest'
import { sampleState } from '../engine/sample'
import { historyReducer, type History } from './reducer'

const start = (): History => ({ state: sampleState(), past: [] })

describe('reducer', () => {
  it('logging a deposit that settles a planned flow marks it done with what happened', () => {
    const h = historyReducer(start(), {
      type: 'logTxn',
      txn: { id: 't', potId: 'p-mmf', type: 'deposit', date: '2026-12-06', time: '11:00', amount: 500_000_00, settles: 's-back' },
    })
    const back = h.state.flows.find((f) => f.id === 's-back')!
    expect(back.status).toBe('done')
    expect(back.actual).toEqual({ date: '2026-12-06', time: '11:00', amount: 500_000_00, parked: undefined })
    expect(h.state.changes[0].summary).toContain('settles Holiday money back')
  })

  it('savings paid into Fund 724 before its plan date is parked', () => {
    let h = historyReducer(start(), { type: 'savePot', pot: { id: 'p-park', name: 'Fund 724 · Salary parking', product: 'fund724', inPlan: true } })
    h = historyReducer(h, { type: 'logTxn', txn: { id: 't', potId: 'p-park', type: 'deposit', date: '2026-12-24', amount: 400_000_00, settles: 's-dec' } })
    expect(h.state.flows.find((f) => f.id === 's-dec')!.actual?.parked).toBe(true)
  })

  it('deleting the transaction puts the flow back to planned', () => {
    let h = historyReducer(start(), { type: 'logTxn', txn: { id: 't', potId: 'p-mmf', type: 'deposit', date: '2026-12-06', amount: 1, settles: 's-back' } })
    h = historyReducer(h, { type: 'deleteTxn', id: 't' })
    expect(h.state.flows.find((f) => f.id === 's-back')!.status).toBe('planned')
  })

  it('undo goes back one edit at a time', () => {
    const a = start()
    const b = historyReducer(a, { type: 'cancelFlow', id: 's-car', reason: 'Postponed purchase' })
    expect(b.state.flows.find((f) => f.id === 's-car')!.cancelReason).toBe('Postponed purchase')
    expect(b.state.changes[0].summary).toContain('Postponed purchase')
    const restored = historyReducer(b, { type: 'restoreFlow', id: 's-car' })
    expect(restored.state.flows.find((f) => f.id === 's-car')!.cancelReason).toBeUndefined()
    const c = historyReducer(b, { type: 'undo' })
    expect(c.state).toBe(a.state)
    expect(c.past).toHaveLength(0)
  })
})
