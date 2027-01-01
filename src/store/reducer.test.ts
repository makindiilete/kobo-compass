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

  it('one answer is one change and one undo, and its two sides stay together', () => {
    const a = start()
    const b = historyReducer(a, { type: 'record', entry: { type: 'moved', date: '2027-01-01', time: '09:00', from: 'p-pv', to: 'p-mmf', amount: 406_000_00 } })
    expect(b.state.changes).toHaveLength(1)
    expect(b.past).toHaveLength(1)
    const [out, into] = b.state.txns.slice(-2)
    const edited = historyReducer(b, { type: 'editTxn', txn: { ...into, amount: 405_500_00, time: '10:00' } })
    expect(edited.state.txns.find((t) => t.id === out.id)).toMatchObject({ type: 'withdraw', amount: 405_500_00, time: '10:00' })
    const gone = historyReducer(b, { type: 'deleteTxn', id: out.id })
    expect(gone.state.txns).toEqual(a.state.txns)
  })

  it('deleting one of two deposits that settle a pay keeps the other', () => {
    const s = start()
    s.state.pots.push({ id: 'p-724', name: 'GT Fund 724', product: 'fund724', inPlan: false })
    const b = historyReducer(s, {
      type: 'record',
      entry: { type: 'paid', date: '2026-12-06', time: '09:00', flowId: 's-back', parts: [{ potId: 'p-mmf', amount: 300_000_00 }, { potId: 'p-724', amount: 200_000_00 }] },
    })
    const back = (h: History) => h.state.flows.find((f) => f.id === 's-back')!
    expect(back(b).actual?.amount).toBe(500_000_00)
    const [one, two] = b.state.txns.slice(-2)
    const c = historyReducer(b, { type: 'deleteTxn', id: two.id })
    expect(back(c)).toMatchObject({ status: 'done', actual: { amount: 300_000_00 } })
    expect(back(historyReducer(c, { type: 'deleteTxn', id: one.id })).status).toBe('planned')
  })
})
