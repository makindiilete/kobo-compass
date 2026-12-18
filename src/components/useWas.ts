import { useMemo } from 'react'
import { matchRows } from '../engine/whatif'
import type { LedgerRow } from '../engine/simulate'
import { useStore } from '../store/useStore'

/**
 * Your saved plan's figures, for showing beside the trial's while a what-if is on.
 * Outside what-if mode `trying` is false and every lookup is undefined.
 */
export function useWas() {
  const { derived, real, whatIf } = useStore()
  const trying = Boolean(whatIf.steps?.length)
  const pairs = useMemo(() => (trying ? matchRows(real.derived.sim.ledger, derived.sim.ledger) : undefined), [trying, real.derived, derived])
  return {
    trying,
    real: trying ? real.derived : undefined,
    /** The same row in your saved plan; undefined when not trying or when the row is new. */
    row: (r: LedgerRow) => pairs?.get(r.id),
    /** True for a trial row your saved plan doesn't have. */
    isNew: (r: LedgerRow) => Boolean(pairs && !pairs.has(r.id)),
    /** The same lookups by ledger row id, for a Plan event that points at its rows. */
    rowById: (id: string) => pairs?.get(id),
    isNewById: (id: string) => Boolean(pairs && !pairs.has(id)),
  }
}
