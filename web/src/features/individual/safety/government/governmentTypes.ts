/**
 * `GET /care/government/summary` (plan section 4.4) as the web reads it. Figures are kept exactly as the backend sends
 * them: the web never adds, subtracts or fills a cell (a hidden cell stays null, a total stays the backend's total).
 */

/** The thresholds the note names before the first answer brings the backend's own (`suppressedBelow`, `minEnrolledPerArea`). */
export const DEFAULT_SUPPRESSED_BELOW = 5
export const DEFAULT_MIN_ENROLLED_PER_AREA = 20

/** The five daily counts that have a period total. */
export const COUNT_FIELDS = ['alerted', 'needHelp', 'unreachable', 'hospitalRequested', 'hospitalAccepted'] as const
export type CountField = (typeof COUNT_FIELDS)[number]

/** Every daily column, in table order: the five counts, then the median. */
export const DAY_FIELDS = [...COUNT_FIELDS, 'medianMinutesToFirstResponder'] as const
export type DayField = (typeof DAY_FIELDS)[number]

/** A calendar day, `YYYY-MM-DD` (days follow the backend's `stats.zone`, Asia/Ho_Chi_Minh). */
export type DayKey = string

/**
 * One day of one area. `computed = false`: the day is not computed yet, every cell is null and reads "—".
 * `computed = true` and a cell null: the cell is hidden (a small group, or hidden to protect one) and reads "< 5".
 */
export interface AreaDay {
  readonly date: DayKey
  readonly computed: boolean
  readonly alerted: number | null
  readonly needHelp: number | null
  readonly unreachable: number | null
  readonly hospitalRequested: number | null
  readonly hospitalAccepted: number | null
  /** Shown only when at least 5 incidents of the day had someone respond; null otherwise. */
  readonly medianMinutesToFirstResponder: number | null
}

/** A period total: the sum of the cells on show (by the backend). `atLeast` when a cell was hidden or not computed. */
export interface PeriodTotal {
  readonly value: number
  readonly atLeast: boolean
}

export type AreaTotals = Readonly<Record<CountField, PeriodTotal>>

export const HIDDEN_REASONS = ['FEW_ENROLLED'] as const
export type HiddenReason = (typeof HIDDEN_REASONS)[number]

interface AreaBase {
  readonly areaId: string
  readonly areaName: string
}

/** An area with figures. */
export interface ShownArea extends AreaBase {
  readonly hidden: false
  readonly days: readonly AreaDay[]
  readonly totals: AreaTotals
}

/**
 * An area too small to show (fewer than `minEnrolledPerArea` people enrolled on the latest computed day). It carries no
 * figures at all, so no component can show one by mistake.
 */
export interface HiddenArea extends AreaBase {
  readonly hidden: true
  /** Null when the backend sends none or a reason the web does not know yet. */
  readonly hiddenReason: HiddenReason | null
}

export type AreaSummary = ShownArea | HiddenArea

export interface GovernmentSummary {
  readonly organization: { readonly id: string; readonly name: string }
  /** The range the figures cover (the backend's default or clipped range when the request had none or too late a day). */
  readonly from: DayKey
  readonly to: DayKey
  /** The last day with figures; the latest day the range picker offers. */
  readonly dataThrough: DayKey
  /** Groups under this size are hidden (5). */
  readonly suppressedBelow: number
  /** Areas with fewer people enrolled show no figures (20). */
  readonly minEnrolledPerArea: number
  /** Some rows in the range are made-up local demo data: the page says so in a band. */
  readonly synthetic: boolean
  readonly areas: readonly AreaSummary[]
}

/** The range asked for. Null asks for the backend's default (no `from`, no `to`). */
export interface DayRange {
  readonly from: DayKey
  readonly to: DayKey
}
