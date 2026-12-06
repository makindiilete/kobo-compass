import { describe, expect, it } from 'vitest'
import { derive } from '../engine/derive'
import { sampleState } from '../engine/sample'
import { compareWhatIf, matchRows } from '../engine/whatif'
import { apply } from './reducer'
import { monthlySavings, oneOff } from './whatIf'

const now = new Date('2026-12-06T09:00:00Z')

describe('what-if', () => {
  const real = sampleState()
  const step = monthlySavings(real, 500_000_00, '2026-12')

  it('adds to each planned monthly saving in range by default', () => {
    for (const a of step.actions) {
      if (a.type !== 'saveFlow') throw new Error('expected saveFlow')
      const before = real.flows.find((f) => f.id === a.flow.id)!
      expect(before.status).toBe('planned')
      expect(a.flow.amount).toBe(before.amount + 500_000_00)
    }
    expect(step.actions.length).toBeGreaterThan(0)
    expect(step.actions.some((a) => a.type === 'saveFlow' && a.flow.id === 's-nov')).toBe(false) // done in November: untouched
  })

  it('can set each month to an amount instead, within a range', () => {
    const set = monthlySavings(real, 900_000_00, '2027-01', '2027-03', 'set')
    expect(set.actions.length).toBe(3)
    expect(set.actions.every((a) => a.type === 'saveFlow' && a.flow.amount === 900_000_00)).toBe(true)
  })

  it('saving more earns more and leaves more saved', () => {
    const trial = step.actions.reduce((s, a) => apply(s, a), real)
    const c = compareWhatIf(derive(real, now), derive(trial, now), real.settings.end)
    for (const row of c.rows) expect(row.trial).toBeGreaterThanOrEqual(row.real)
    expect(c.rows[0].trial).toBeGreaterThan(c.rows[0].real)
  })

  it('leaves the real plan untouched', () => {
    const before = JSON.stringify(real)
    step.actions.reduce((s, a) => apply(s, a), real)
    expect(JSON.stringify(real)).toBe(before)
  })

  it('applies as one change-log entry', () => {
    const extra = oneOff('in', 'Contract gig', 500_000_00, '2026-12-28')
    const next = apply(real, { type: 'applyWhatIf', actions: [...step.actions, ...extra.actions], summary: 'gig' })
    expect(next.changes.length).toBe(real.changes.length + 1)
    expect(next.changes[0].summary).toBe('Applied what-if: gig')
    expect(next.flows.some((f) => f.reason === 'Contract gig')).toBe(true)
  })

  it('pairs each trial row with the same row in the plan, so the old figure can be shown', () => {
    const trial = step.actions.reduce((s, a) => apply(s, a), real)
    const r = derive(real, now).sim.ledger
    const t = derive(trial, now).sim.ledger
    const pairs = matchRows(r, t)
    const jan = t.find((x) => x.kind === 'income' && x.date === '2027-01-31')!
    expect(pairs.get(jan.id)!.amount).toBe(jan.amount - 500_000_00)
    const nov = t.find((x) => x.flowId === 's-nov')!
    expect(pairs.get(nov.id)!.amount).toBe(nov.amount) // unchanged rows still pair up
  })
})
