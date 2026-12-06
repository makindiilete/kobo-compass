import { describe, expect, it } from 'vitest'
import { derive } from '../engine/derive'
import { sampleState } from '../engine/sample'
import { compareWhatIf } from '../engine/whatif'
import { apply } from './reducer'
import { monthlySavings, oneOff } from './whatIf'

const now = new Date('2026-12-06T09:00:00Z')

describe('what-if', () => {
  const real = sampleState()
  const step = monthlySavings(real, 900_000_00, '2026-12')

  it('changes only the planned monthly savings in range', () => {
    const changed = step.actions.map((a) => (a.type === 'saveFlow' ? a.flow : undefined))
    expect(changed.length).toBeGreaterThan(0)
    expect(changed.every((f) => f && f.status === 'planned' && f.kind === 'income' && f.amount === 900_000_00)).toBe(true)
    expect(changed.some((f) => f?.id === 's-nov')).toBe(false) // done in November: untouched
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
})
