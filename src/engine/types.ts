/**
 * Kobo Compass data model.
 *
 * Money is always an integer number of KOBO (₦1 = 100 kobo) in stored state.
 * Dates are ISO strings `YYYY-MM-DD` in Lagos time; times are `HH:mm`.
 * Nothing derived (balances, interest, moves) is ever stored: it is worked out
 * by the engine from this state every time.
 */

export type IsoDate = string
export type Kobo = number

/** The three products a plan can run on. */
export type Product = 'mmf' | 'fund724' | 'piggyvest'

/**
 * A planned or real movement of money between you and your savings.
 * - `income`:  money arriving to be saved (monthly savings, a lump sum).
 * - `bill`:    money leaving for a purpose (school fees, rent, building).
 * - `takeOut`: money borrowed from the savings that should come back.
 * - `return`:  money paid back for an earlier `takeOut` (`linksTo` its id).
 */
export type FlowKind = 'income' | 'bill' | 'takeOut' | 'return'

export type FlowStatus = 'planned' | 'done' | 'cancelled'

export interface Flow {
  id: string
  kind: FlowKind
  /** Positive amount in kobo, as planned. The kind gives the direction. */
  amount: Kobo
  /** The date the plan expects it. */
  date: IsoDate
  reason: string
  status: FlowStatus
  /** Set when done: what really happened. Projections use these over the plan. */
  actual?: {
    date: IsoDate
    time?: string
    amount: Kobo
    /** True when income that arrives early was parked in Fund 724 (it is still invested on `date`). */
    parked?: boolean
  }
  /** For `return`: the `takeOut` it pays back. */
  linksTo?: string
  /** Groups repeats (e.g. every school-fees bill) so they share one name. */
  seriesId?: string
  /**
   * For `income` that arrives before it is invested (monthly savings on the 24th,
   * invested on `date`): it is parked in Fund 724 from this day.
   */
  arrivesOn?: IsoDate
  /**
   * For money already committed elsewhere when the plan started
   * (the Nov savings in a PiggyVest SafeLock): it sits in that product
   * on every plan until `lockedUntil`, then joins as matured money.
   */
  lockedIn?: { product: 'piggyvest'; until: IsoDate }
  /** Why this planned move was cancelled, kept for audit trail until restored. */
  cancelReason?: string
}

export interface RateEntry {
  id: string
  product: Product
  /** Applies to every day on or after this date, until a later entry. */
  from: IsoDate
  /** Yearly rate in percent, e.g. 16.77 */
  rate: number
  source: 'quoted' | 'statement' | 'manual'
  note?: string
  /** Replaced entries stay for history but are ignored. */
  replaced?: boolean
}

export interface Holiday {
  date: IsoDate
  name: string
  /** Islamic holidays wait for the Federal Government's announcement. */
  approx?: boolean
}

export interface Pot {
  id: string
  name: string
  product: Product
  /** Counts toward "Plan vs reality" (false for the construction money). */
  inPlan: boolean
  /** A pot can be closed and stays for history. */
  closed?: boolean
}

export type PotTxnType = 'deposit' | 'withdraw' | 'statement'

/** A real movement in one pot, as logged on the Pots page. */
export interface PotTxn {
  id: string
  potId: string
  type: PotTxnType
  date: IsoDate
  time?: string
  /** For deposit/withdraw: the money moved. For statement: accrued interest shown by the provider. */
  amount: Kobo
  /** For PiggyVest deposits: the lock's maturity date. */
  lockUntil?: IsoDate
  /** For statement checks: interest is posted up to this date (inclusive). */
  postedTo?: IsoDate
  note?: string
  /** The planned flow this settles, if any. Several transactions can settle one flow (pay split over two pots). */
  settles?: string
  /** For a deposit into Fund 724: the bill this money is waiting to pay. */
  forBill?: string
  /** Your own money moving between two pots: both sides carry the same id, and neither is new money. */
  moveId?: string
  /** You confirmed the provider's app already shows this deposit, before its value date. */
  landed?: boolean
  /** A statement entered as the pot's whole balance; the interest is worked out from it. */
  balance?: Kobo
  /** With `balance`: transactions dated after `postedTo` that the balance already includes. */
  seen?: string[]
  /** With `balance`: transactions dated up to `postedTo` that the balance does not show yet. */
  missing?: string[]
}

export interface Settings {
  /** The plan Today, Plan and the reminders follow. */
  plan: Product
  /** First day of the plan. */
  start: IsoDate
  /** Last day the plan is drawn to. */
  end: IsoDate
  /** The date the "one year" figure is measured by. */
  horizon: IsoDate
  /** Money sent after this time earns from the next working day. */
  cutoff: string
  mmfMinHoldDays: number
  /** Request a withdrawal this many working days before a bill. */
  requestLeadDays: number
  /** Round money moved to Fund 724 for the 30-day rule up to this many kobo. */
  overflowRoundTo: Kobo
  piggyvestTaxPercent: number
  /** Fund 724 pays out in minutes up to this amount. */
  fund724InstantLimit: Kobo
}

export interface ChangeEntry {
  id: string
  at: string
  summary: string
}

export interface State {
  version: 1
  settings: Settings
  flows: Flow[]
  rates: RateEntry[]
  holidays: Holiday[]
  pots: Pot[]
  txns: PotTxn[]
  changes: ChangeEntry[]
}
